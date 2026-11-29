import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Publish, SnowGlobe } from '../model/snowglobe'
import { fetchPublishesById, fetchPublishesSince } from './api'
import { followSnowGlobe } from './follow'
import { listen } from './live'

vi.mock('./api')
vi.mock('./live')

const session = { accessToken: 'token', addonName: 'snowglobe', addonVersion: '1.0.0', projectName: 'demo' }
const anna: Publish = {
  id: 'v1',
  name: 'animMain v001',
  taskType: 'Animation',
  folderPath: '/sq01/sh010',
  folderId: 'sh010',
  author: 'anna',
  status: 'Pending review',
  publishedAt: 10,
  machine: null,
  inReview: false,
  inputs: [],
}

/** Start following a snow globe and hand back what a test needs to play AYON's part. */
function follow() {
  const snowGlobe: SnowGlobe = { project: 'demo', since: 0, publishes: [] }
  const changes: string[] = []
  const told = { times: 0 }
  const stop = followSnowGlobe(session, snowGlobe, (batch) => {
    told.times++
    changes.push(...batch.map(({ kind, publish }) => `${kind} ${publish.id}`))
  })
  const { onOpen, onEvent } = vi.mocked(listen).mock.calls[0][3]
  const emit = (topic: string, entityId: string) => onEvent({ topic, summary: { entityId } })
  return { snowGlobe, changes, told, onOpen, onEvent, emit, stop }
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.mocked(listen).mockReturnValue(() => {})
  vi.mocked(fetchPublishesSince).mockResolvedValue([])
  vi.mocked(fetchPublishesById).mockResolvedValue([])
})

afterEach(() => {
  vi.resetAllMocks()
  vi.useRealTimers()
})

it('loads the publishes of the day when the connection opens', async () => {
  vi.mocked(fetchPublishesSince).mockResolvedValue([anna])
  const { changes, onOpen } = follow()

  onOpen()
  await vi.runAllTimersAsync()

  expect(changes).toEqual(['new v1'])
})

it('tells the day even when it is empty, so that zero is known to be zero', async () => {
  const { changes, told, onOpen, emit } = follow()

  onOpen()
  await vi.runAllTimersAsync()
  expect(told.times).toBe(1)
  expect(changes).toEqual([])

  // A live batch that brings nothing is not told.
  emit('entity.version.created', 'unknown')
  await vi.runAllTimersAsync()
  expect(told.times).toBe(1)
})

it('reports nothing once stopped, even for an answer already on its way', async () => {
  vi.mocked(fetchPublishesSince).mockResolvedValue([anna])
  const { changes, onOpen, stop } = follow()

  onOpen()
  stop()
  await vi.runAllTimersAsync()

  expect(changes).toEqual([])
})

it('resolves a burst of events with a single query', async () => {
  const { emit } = follow()

  emit('entity.version.created', 'v1')
  emit('entity.version.created', 'v2')
  await vi.runAllTimersAsync()

  expect(fetchPublishesById).toHaveBeenCalledOnce()
  expect(fetchPublishesById).toHaveBeenCalledWith(session, 'demo', ['v1', 'v2'])
})

it('reports a change of status on a version, however old it is', async () => {
  const lastWeek = { ...anna, publishedAt: -1 }
  vi.mocked(fetchPublishesById).mockResolvedValue([lastWeek])
  const { changes, emit } = follow()

  emit('entity.version.status_changed', 'v1')
  await vi.runAllTimersAsync()

  expect(changes).toEqual(['statusChanged v1'])
})

it('reports a comment written on a version', async () => {
  vi.mocked(fetchPublishesById).mockResolvedValue([anna])
  const { changes, onEvent } = follow()

  const reference = { entity_id: 'v1', entity_type: 'version', reference_type: 'origin' }
  onEvent({ topic: 'activity.created', summary: { activity_type: 'comment', references: [reference] } })
  onEvent({ topic: 'activity.created', summary: { activity_type: 'watch', references: [{ ...reference, entity_id: 'v2' }] } })
  await vi.runAllTimersAsync()

  expect(fetchPublishesById).toHaveBeenCalledWith(session, 'demo', ['v1'])
  expect(changes).toEqual(['new v1', 'commented v1'])
})

it('still reports what happened to a version when the query about it fails first', async () => {
  vi.mocked(fetchPublishesById).mockRejectedValueOnce(new Error('server down')).mockResolvedValue([anna])
  const { changes, emit } = follow()

  emit('entity.version.status_changed', 'v1')
  await vi.runAllTimersAsync()

  expect(changes).toContain('statusChanged v1')
})

it('ignores a comment written on something else than a version', async () => {
  const { onEvent } = follow()

  const reference = { entity_id: 't1', entity_type: 'task', reference_type: 'origin' }
  onEvent({ topic: 'activity.created', summary: { activity_type: 'comment', references: [reference] } })
  await vi.runAllTimersAsync()

  expect(fetchPublishesById).not.toHaveBeenCalled()
})

it('leaves a failing server alone: one catch-up per retry delay, whatever happened meanwhile', async () => {
  vi.mocked(fetchPublishesSince).mockRejectedValue(new Error('server down'))
  vi.mocked(fetchPublishesById).mockRejectedValue(new Error('server down'))
  const { onOpen, emit } = follow()

  onOpen()
  for (let second = 0; second < 60; second++) {
    emit('entity.version.status_changed', `v${second}`)
    await vi.advanceTimersByTimeAsync(1000)
  }

  // A minute of outage, one event per second: a dozen retries, not hundreds of requests.
  const requests = vi.mocked(fetchPublishesSince).mock.calls.length + vi.mocked(fetchPublishesById).mock.calls.length
  expect(requests).toBeLessThanOrEqual(15)
})

it('removes a deleted version without asking the server', async () => {
  vi.mocked(fetchPublishesSince).mockResolvedValue([anna])
  const { snowGlobe, changes, onOpen, emit } = follow()
  onOpen()
  await vi.runAllTimersAsync()

  emit('entity.version.deleted', 'v1')

  expect(changes).toEqual(['new v1', 'removed v1'])
  expect(snowGlobe.publishes).toEqual([])
  expect(fetchPublishesById).not.toHaveBeenCalled()
})

it('falls back to a full catch-up when a query fails', async () => {
  vi.mocked(fetchPublishesById).mockRejectedValueOnce(new Error('server down')).mockResolvedValue([anna])
  vi.mocked(fetchPublishesSince).mockResolvedValue([anna])
  const { changes, emit } = follow()

  emit('entity.version.created', 'v1')
  await vi.runAllTimersAsync()

  expect(changes).toEqual(['new v1'])
})

it('tells each failure to load, so that whoever waits knows why', async () => {
  vi.mocked(fetchPublishesSince).mockRejectedValueOnce(new Error('server down')).mockResolvedValue([anna])
  const snowGlobe: SnowGlobe = { project: 'demo', since: 0, publishes: [] }
  const [troubles, told]: [string[], string[]] = [[], []]
  followSnowGlobe(session, snowGlobe, (batch) => told.push(...batch.map(({ publish }) => publish.id)), (error) => troubles.push(error.message))
  vi.mocked(listen).mock.calls[0][3].onOpen()
  await vi.advanceTimersByTimeAsync(100)

  expect(troubles).toEqual(['server down'])
  expect(told).toEqual([])

  await vi.advanceTimersByTimeAsync(10_000)
  expect(told).toEqual(['v1'])
})

/** Follow a snow globe from viewer.py: no live events, the server is asked now and then. The test says whether the page is in sight. */
function followRemotely() {
  const snowGlobe: SnowGlobe = { project: 'demo', since: 0, publishes: [] }
  const sight = { isHidden: false, listeners: new Set<() => void>() }
  const page = {
    isHidden: () => sight.isHidden,
    onSight: (listener: () => void) => {
      sight.listeners.add(listener)
      return () => sight.listeners.delete(listener)
    },
  }
  const stop = followSnowGlobe({ ...session, remote: 'https://ayon.example' }, snowGlobe, () => {}, () => {}, page)
  const show = (isShown: boolean) => {
    sight.isHidden = !isShown
    for (const listener of sight.listeners) listener()
  }
  return { stop, show, sight, asked: () => vi.mocked(fetchPublishesSince).mock.calls.length }
}

it('asks a remote server every so often while the page is looked at', async () => {
  const { asked, stop } = followRemotely()
  await vi.advanceTimersByTimeAsync(0)
  expect(asked()).toBe(1)
  await vi.advanceTimersByTimeAsync(60_000)
  // Four light asks in a minute; the whole day comes every other minute.
  expect(asked()).toBe(5)
  stop()
  await vi.advanceTimersByTimeAsync(120_000)
  expect(asked()).toBe(5)
})

it('leaves a remote server alone while nobody sees the page, and asks once for all when it is seen again', async () => {
  const { asked, show, sight, stop } = followRemotely()
  await vi.advanceTimersByTimeAsync(0)
  show(false)
  await vi.advanceTimersByTimeAsync(600_000)
  expect(asked()).toBe(1)
  show(true)
  await vi.advanceTimersByTimeAsync(0)
  expect(asked()).toBe(2)
  // Seen again without having missed anything: nothing more is asked.
  show(true)
  await vi.advanceTimersByTimeAsync(0)
  expect(asked()).toBe(2)
  stop()
  expect(sight.listeners.size).toBe(0)
})
