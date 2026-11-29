import { describe, expect, it } from 'vitest'
import { momentsOf } from './moments'
import type { Publish } from './snowglobe'

/** A day of publishes, one a minute, from the task types given in order. */
function day(...taskTypes: (string | null)[]): Publish[] {
  return taskTypes.map((taskType, nth) => ({
    id: `v${nth}`,
    name: `product v${nth}`,
    taskType,
    folderPath: '/sq01/sh010',
    folderId: 'sh010',
    author: 'anna',
    status: 'Pending review',
    publishedAt: nth * 60_000,
    machine: null,
    inReview: false,
    inputs: [],
  }))
}

describe('momentsOf', () => {
  it('tells the first version of the day and where it came from', () => {
    expect(momentsOf(day('Lookdev'))).toEqual([{ id: 'v0', at: 0, text: 'First version of the day, from Lookdev' }])
    expect(momentsOf(day(null))).toEqual([{ id: 'v0', at: 0, text: 'First version of the day' }])
  })

  it('tells the first version of each other department, once', () => {
    const texts = momentsOf(day('Lookdev', 'Animation', 'Lookdev', 'Animation', null, 'FX')).map(({ text }) => text)
    expect(texts).toEqual(['First version of the day, from Lookdev', 'Animation publishes its first version', 'FX publishes its first version'])
  })

  it('tells each version that makes a round number, at the time it was published', () => {
    const moments = momentsOf(day(...Array<string>(50).fill('Animation')))
    expect(moments.slice(1)).toEqual([
      { id: 'v9', at: 9 * 60_000, text: '10th version of the day' },
      { id: 'v49', at: 49 * 60_000, text: '50th version of the day' },
    ])
  })

  it('names nobody', () => {
    for (const { text } of momentsOf(day('Lookdev', 'Animation'))) expect(text).not.toContain('anna')
  })

  it('has nothing to tell of an empty day', () => {
    expect(momentsOf([])).toEqual([])
  })
})
