import { describe, expect, it } from 'vitest'
import {
  CARTLOAD,
  cartloads,
  activeFolders,
  countByDepartment,
  inFolder,
  narrowTo,
  publishCounts,
  recordPublish,
  removePublish,
  whereabouts,
  AT_REVIEW,
  type Publish,
  type Village,
} from './village'

const HOUR = 3_600_000

function village(since = 0): Village {
  return { project: 'demo', since, publishes: [] }
}

function publish(overrides: Partial<Publish> = {}): Publish {
  return {
    id: 'v1',
    name: 'animMain v001',
    taskType: 'Animation',
    folderPath: '/sq01/sh010',
    author: 'anna',
    status: 'Pending review',
    publishedAt: 0,
    machine: null,
    inReview: false,
    inputs: [],
    ...overrides,
  }
}

describe('recordPublish', () => {
  it('adds an unknown publish', () => {
    const demo = village()
    expect(recordPublish(demo, publish())).toBe('new')
    expect(demo.publishes).toHaveLength(1)
  })

  it('refreshes a known publish instead of duplicating it', () => {
    const demo = village()
    recordPublish(demo, publish())
    expect(recordPublish(demo, publish({ status: 'Approved' }))).toBe('updated')
    expect(demo.publishes.map((known) => known.status)).toEqual(['Approved'])
  })

  it('ignores a known publish that has not changed', () => {
    const demo = village()
    recordPublish(demo, publish())
    expect(recordPublish(demo, publish())).toBe('ignored')
  })

  it('ignores a publish older than the village window, and keeps one made right at its start', () => {
    const demo = village(HOUR)
    expect(recordPublish(demo, publish({ id: 'before', publishedAt: HOUR - 1 }))).toBe('ignored')
    expect(recordPublish(demo, publish({ id: 'at', publishedAt: HOUR }))).toBe('new')
    expect(demo.publishes.map((known) => known.id)).toEqual(['at'])
  })

  it('keeps publishes in chronological order, whatever the arrival order', () => {
    const demo = village()
    recordPublish(demo, publish({ id: 'late', publishedAt: 2 * HOUR }))
    recordPublish(demo, publish({ id: 'early', publishedAt: HOUR }))
    expect(demo.publishes.map((known) => known.id)).toEqual(['early', 'late'])
  })
})

describe('removePublish', () => {
  it('forgets a known publish and returns it', () => {
    const demo = village()
    recordPublish(demo, publish())
    expect(removePublish(demo, 'v1')?.id).toBe('v1')
    expect(demo.publishes).toHaveLength(0)
  })

  it('does nothing for an unknown publish', () => {
    expect(removePublish(village(), 'v1')).toBeUndefined()
  })
})

describe('folders', () => {
  const demo = village()
  recordPublish(demo, publish({ id: 'a', folderPath: '/sq01/sh010' }))
  recordPublish(demo, publish({ id: 'b', folderPath: '/sq01/sh020' }))
  recordPublish(demo, publish({ id: 'c', folderPath: '/assets/hero' }))

  it('lists the folders that received a publish, and the folders above them', () => {
    expect(activeFolders(demo, 2)).toEqual(['/assets', '/assets/hero', '/sq01', '/sq01/sh010', '/sq01/sh020'])
    expect(activeFolders(demo, 1)).toEqual(['/assets', '/sq01'])
  })

  it('narrows the village to a folder and everything below it', () => {
    expect(narrowTo(demo, '/sq01').publishes.map((known) => known.id)).toEqual(['a', 'b'])
    expect(narrowTo(demo, '/sq01/sh010').publishes.map((known) => known.id)).toEqual(['a'])
    expect(narrowTo(demo, '').publishes).toHaveLength(3)
  })

  it('does not confuse a folder with another whose name merely starts the same', () => {
    expect(inFolder(publish({ folderPath: '/sq010' }), '/sq01')).toBe(false)
  })
})

describe('publishCounts', () => {
  it('counts the recent publishes of each department, and nothing else', () => {
    const demo = village()
    recordPublish(demo, publish({ id: 'old', taskType: 'Layout', publishedAt: 0 }))
    recordPublish(demo, publish({ id: 'a', taskType: 'Animation', publishedAt: 2 * HOUR }))
    recordPublish(demo, publish({ id: 'b', taskType: 'Animation', publishedAt: 2.5 * HOUR }))
    recordPublish(demo, publish({ id: 'loose', taskType: null, publishedAt: 2.5 * HOUR }))
    expect(publishCounts(demo, 2.5 * HOUR, HOUR)).toEqual(new Map([['Animation', 2]]))
  })
})

describe('whereabouts', () => {
  it('places each artist at the building of their latest publish', () => {
    const demo = village()
    recordPublish(demo, publish({ id: 'a', taskType: 'Layout', publishedAt: HOUR }))
    recordPublish(demo, publish({ id: 'b', taskType: 'Animation', publishedAt: 2 * HOUR }))
    expect(whereabouts(demo, 2 * HOUR, 8 * HOUR)).toEqual(new Map([['anna', 'Animation']]))
  })

  it('places at the review an artist whose latest version is in review', () => {
    const demo = village()
    recordPublish(demo, publish({ id: 'a', taskType: 'Layout', publishedAt: HOUR, inReview: true }))
    expect(whereabouts(demo, 2 * HOUR, 8 * HOUR)).toEqual(new Map([['anna', AT_REVIEW]]))
  })

  it('leaves out artists who have been idle for too long', () => {
    const demo = village()
    recordPublish(demo, publish({ publishedAt: 0 }))
    expect(whereabouts(demo, 9 * HOUR, 8 * HOUR).size).toBe(0)
  })

  it('ignores publishes made outside any task', () => {
    const demo = village()
    recordPublish(demo, publish({ taskType: null }))
    expect(whereabouts(demo, 0, 8 * HOUR).size).toBe(0)
  })
})

describe('countByDepartment', () => {
  it('counts the publishes of each department, and of each artist', () => {
    const today = village()
    recordPublish(today, publish({ id: 'a', taskType: 'Animation', author: 'anna' }))
    recordPublish(today, publish({ id: 'b', taskType: 'Animation', author: 'boris' }))
    recordPublish(today, publish({ id: 'c', taskType: null, author: 'anna' }))

    expect(countByDepartment(today)).toEqual(new Map([['Animation', 2]]))
  })
})

describe('cartloads', () => {
  it('counts the full ones, what lies loose, and what is left to fill the pile', () => {
    expect(CARTLOAD).toBe(25 + 16 + 9 + 4 + 1)
    expect(cartloads(0)).toEqual({ full: 0, loose: 0, toNext: CARTLOAD })
    expect(cartloads(10)).toEqual({ full: 0, loose: 10, toNext: CARTLOAD - 10 })
    expect(cartloads(CARTLOAD)).toEqual({ full: 1, loose: 0, toNext: CARTLOAD })
    expect(cartloads(835)).toEqual({ full: 15, loose: 10, toNext: 45 })
  })
})
