import { describe, expect, it } from 'vitest'
import { clockIn, SPANS } from './span'

const NOW = new Date(2026, 10, 22, 15, 30).getTime()

describe('spans', () => {
  it('starts today at midnight, the last day 24 hours ago, the last week 7 days ago', () => {
    expect(SPANS.live.startAt(NOW)).toBe(new Date(2026, 10, 22).getTime())
    expect(NOW - SPANS.day.startAt(NOW)).toBe(24 * 3600_000)
    expect(NOW - SPANS.week.startAt(NOW)).toBe(7 * 24 * 3600_000)
  })

  it('names the day of the week on the clock of a week only', () => {
    const weekday = new Date(NOW).toLocaleDateString('en', { weekday: 'short' })
    expect(clockIn('week', NOW)).toBe(`${weekday} ${clockIn('live', NOW)}`)
    expect(clockIn('day', NOW)).toBe(clockIn('live', NOW))
  })
})
