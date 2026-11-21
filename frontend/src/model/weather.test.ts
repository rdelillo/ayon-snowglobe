import { describe, expect, it } from 'vitest'
import { isRaining, morningMist } from './weather'

describe('isRaining', () => {
  it('rains some hours of some days, the same for the same hour', () => {
    const hours = Array.from({ length: 24 * 365 }, (_, nth) => new Date(2026, 0, 1, nth))
    const rainy = hours.filter(isRaining).length / hours.length
    expect(rainy).toBeGreaterThan(0.03)
    expect(rainy).toBeLessThan(0.2)
    expect(isRaining(new Date(2026, 5, 3, 14, 5))).toBe(isRaining(new Date(2026, 5, 3, 14, 50)))
  })
})

describe('morningMist', () => {
  it('is thickest at dawn and gone by mid-morning', () => {
    expect(morningMist(3)).toBe(0)
    expect(morningMist(6)).toBe(1)
    expect(morningMist(8)).toBeGreaterThan(0)
    expect(morningMist(11)).toBe(0)
  })
})
