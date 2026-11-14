import { describe, expect, it } from 'vitest'
import { lotsFor, sizeFor } from './growth'

describe('a workshop grows', () => {
  it.each([
    [0, 1, 0.8],
    [1, 1, 1],
    [4, 1, 1],
    [5, 2, 1.25],
    [14, 2, 1.25],
    [15, 3, 1.5],
    [400, 3, 1.5],
  ])('with %i presents: %i lots, drawn at %f', (made, lots, size) => {
    expect(lotsFor(made)).toBe(lots)
    expect(sizeFor(made)).toBeCloseTo(size)
  })
})
