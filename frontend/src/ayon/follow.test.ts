import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Publish, Village } from '../model/village'
import { fetchPublishesById, fetchPublishesSince } from './api'
import { followVillage } from './follow'
import { listen } from './live'

vi.mock('./api')
vi.mock('./live')

const session = { accessToken: 'token' }
const anna: Publish = {
  id: 'v1',
  taskType: 'Animation',
  product: 'animationMain',
  folderPath: '/sq01/sh010',
  version: 1,
  author: 'anna',
  status: 'Pending review',
  publishedAt: 10,
}

/** Start following a village and hand back what a test needs to play AYON's part. */
function follow() {
  const village: Village = { project: 'demo', since: 0, publishes: [] }
  const changes: string[] = []
  const stop = followVillage(session, village, (batch) =>
    changes.push(...batch.map(({ kind, publish }) => `${kind} ${publish.id}`)),
  )
  const { onOpen, onEvent } = vi.mocked(listen).mock.calls[0][3]
  const emit = (topic: string, entityId: string) => onEvent({ topic, summary: { entityId } })
  return { village, changes, onOpen, emit, stop }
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

it('removes a deleted version without asking the server', async () => {
  vi.mocked(fetchPublishesSince).mockResolvedValue([anna])
  const { village, changes, onOpen, emit } = follow()
  onOpen()
  await vi.runAllTimersAsync()

  emit('entity.version.deleted', 'v1')

  expect(changes).toEqual(['new v1', 'removed v1'])
  expect(village.publishes).toEqual([])
  expect(fetchPublishesById).not.toHaveBeenCalled()
})

it('falls back to a full catch-up when a query fails', async () => {
  vi.mocked(fetchPublishesById).mockRejectedValue(new Error('server down'))
  vi.mocked(fetchPublishesSince).mockResolvedValue([anna])
  const { changes, emit } = follow()

  emit('entity.version.created', 'v1')
  await vi.runAllTimersAsync()

  expect(changes).toEqual(['new v1'])
})
