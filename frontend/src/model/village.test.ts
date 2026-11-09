import { describe, expect, it } from 'vitest'
import {
  activeFolders,
  countBy,
  inFolder,
  levelOf,
  levelProgress,
  toNextLevel,
  narrowTo,
  publishCounts,
  recordPublish,
  removePublish,
  whereabouts,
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

describe('countBy', () => {
  it('counts the publishes of each department, and of each artist', () => {
    const today = village()
    recordPublish(today, publish({ id: 'a', taskType: 'Animation', author: 'anna' }))
    recordPublish(today, publish({ id: 'b', taskType: 'Animation', author: 'boris' }))
    recordPublish(today, publish({ id: 'c', taskType: null, author: 'anna' }))

    expect(countBy(today, 'taskType')).toEqual(new Map([['Animation', 2]]))
    expect(countBy(today, 'author')).toEqual(new Map([['anna', 2], ['boris', 1]]))
  })
})

describe('levelOf', () => {
  it.each([[0, 0], [1, 1], [2, 1], [3, 2], [5, 2], [6, 3], [10, 4], [55, 10]])('gives %i publishes level %i', (count, level) => {
    expect(levelOf(count)).toBe(level)
  })
})

describe('levelProgress', () => {
  it.each([[0, 0], [1, 0], [2, 0.5], [3, 0], [4, 1 / 3], [5, 2 / 3], [6, 0]])('puts %i publishes %f of the way to the next level', (count, progress) => {
    expect(levelProgress(count)).toBeCloseTo(progress)
  })
})

describe('toNextLevel', () => {
  it.each([[0, 1], [1, 2], [2, 1], [3, 3], [5, 1], [166, 5]])('from %i publishes, %i more reach the next level', (count, more) => {
    expect(toNextLevel(count)).toBe(more)
    expect(levelOf(count + more)).toBe(levelOf(count) + 1)
    expect(levelOf(count + more - 1)).toBe(levelOf(count))
  })
})
