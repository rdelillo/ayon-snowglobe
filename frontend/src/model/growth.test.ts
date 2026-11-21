import { describe, expect, it } from 'vitest'
import { heatFor, lotsFor, sizeFor } from './growth'

describe('a workshop grows', () => {
  it.each([
    [0, 1, 0.85],
    [1, 1, 1],
    [24, 1, 1],
    [25, 2, 1],
    [199, 2, 1],
    [200, 3, 1],
    [40_000, 3, 1],
  ])('with %i versions to date: %i lots, drawn at %f', (made, lots, size) => {
    expect(lotsFor(made)).toBe(lots)
    expect(sizeFor(made)).toBeCloseTo(size)
  })
})

describe('a sign warms up', () => {
  it.each([
    [0, 0],
    [1, 1],
    [5, 2],
    [15, 3],
  ])('with %i versions of the day: heat %i', (made, heat) => expect(heatFor(made)).toBe(heat))

  it('needs as many days of work over a longer span', () => {
    expect(heatFor(15, 7)).toBe(1)
    expect(heatFor(35, 7)).toBe(2)
    expect(heatFor(105, 7)).toBe(3)
  })
})
