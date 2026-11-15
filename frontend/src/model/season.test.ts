import { describe, expect, it } from 'vitest'
import { seasonOf } from './season'

describe('seasonOf', () => {
  it('is autumn in October and November, Christmas in December', () => {
    expect(seasonOf(new Date(2026, 9, 1))).toBe('autumn')
    expect(seasonOf(new Date(2026, 10, 30))).toBe('autumn')
    expect(seasonOf(new Date(2026, 8, 30))).toBe('other')
    expect(seasonOf(new Date(2026, 11, 1))).toBe('christmas')
    expect(seasonOf(new Date(2027, 0, 1))).toBe('other')
  })
})
