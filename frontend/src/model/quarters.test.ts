import { describe, expect, it } from 'vitest'
import { quarterOf } from './quarters'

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
