import { describe, expect, it } from 'vitest'
import { countByLand, quarterOf } from './quarters'

describe('quarterOf', () => {
  it.each([
    ['Modeling', 'assets'],
    ['Texture', 'assets'],
    ['Rigging', 'assets'],
    ['Animation', 'shots'],
    ['Compositing', 'shots'],
    ['Layout Art', 'shots'],
    ['Generic', 'others'],
  ])('puts %s with the %s', (taskType, quarter) => expect(quarterOf(taskType)).toBe(quarter))
})

describe('countByLand', () => {
  it('counts the versions of each land, the busiest first, leaving out those without a task type', () => {
    expect(countByLand(['Modeling', 'Compositing', 'Lighting', null, 'Edit', 'Rigging', 'Animation', 'Generic'])).toEqual([
      ['shots', 4],
      ['assets', 2],
      ['others', 1],
    ])
  })

  it('counts nothing for no version', () => {
    expect(countByLand([])).toEqual([])
  })
})
