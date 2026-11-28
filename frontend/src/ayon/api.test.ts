import { describe, expect, it } from 'vitest'
import { isWorthAsking } from './api'

describe('isWorthAsking', () => {
  const DAY = 24 * 3600_000

  it('asks for a picture the settings name, and never for one they say is not there', () => {
    expect(isWorthAsking('logo.png', undefined, 0)).toBe(true)
    expect(isWorthAsking('logo.png', 0, 1000)).toBe(true)
    expect(isWorthAsking(null, undefined, 0)).toBe(false)
    expect(isWorthAsking('', undefined, 0)).toBe(false)
  })

  it('tries once when the settings were not told, then not again for a day', () => {
    expect(isWorthAsking(undefined, undefined, 5000)).toBe(true)
    expect(isWorthAsking(undefined, 5000, 5000 + DAY - 1)).toBe(false)
    expect(isWorthAsking(undefined, 5000, 5000 + DAY)).toBe(true)
  })

  it('holds while the miss is recent, and asks when what was kept cannot be read', () => {
    expect(isWorthAsking(undefined, 5000, 4000)).toBe(false)
    expect(isWorthAsking(undefined, Number.NaN, 4000)).toBe(true)
  })
})
