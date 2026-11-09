import { describe, expect, it } from 'vitest'
import { darkness, hourOf, isLive, replayedTime, showDelays } from './time'

const MINUTE = 60_000
const NOON = 12 * 60 * MINUTE

describe('showDelays', () => {
  it('shows a live publish at once', () => {
    expect(showDelays([NOON - 1000], NOON, 15_000)).toEqual([0])
  })

  it('replays older publishes in order, squeezed into the replay time', () => {
    const morning = [NOON - 240 * MINUTE, NOON - 120 * MINUTE, NOON - 60 * MINUTE]
    expect(showDelays(morning, NOON, 16_000)).toEqual([0, 8000, 12_000])
  })

  it('keeps the order whatever the order of arrival', () => {
    const [late, early] = showDelays([NOON - 60 * MINUTE, NOON - 120 * MINUTE], NOON, 10_000)
    expect(early).toBeLessThan(late)
  })

  it('handles history and live publishes together', () => {
    expect(showDelays([NOON - 120 * MINUTE, NOON - 60 * MINUTE, NOON], NOON, 10_000)).toEqual([0, 5000, 0])
  })

  it('has nothing to schedule for an empty day', () => {
    expect(showDelays([], NOON, 10_000)).toEqual([])
  })
})

describe('darkness', () => {
  it.each([
    [0, 1],
    [4.9, 1],
    [6, 0.5],
    [7, 0],
    [12, 0],
    [18, 0],
    [19.5, 0.5],
    [21, 1],
    [23.9, 1],
  ])('at %f h is %f', (hour, expected) => {
    expect(darkness(hour)).toBeCloseTo(expected)
  })
})

describe('showDelays, when the day is seen again on request', () => {
  it('replays the publishes of this very minute in their turn, at the end', () => {
    const day = [NOON - 120 * MINUTE, NOON - 60 * MINUTE, NOON - 1000]
    const [first, second, last] = showDelays(day, NOON, 12_000, true)
    expect([first, second]).toEqual([0, 6000])
    expect(last).toBeGreaterThan(11_000)
  })
})

describe('showDelays, with clocks that disagree', () => {
  it('never waits longer than the replay, nor for a time that is not a number', () => {
    expect(showDelays([NOON], NOON, 12_000, true)).toEqual([0])
    expect(showDelays([NOON - 1000, NOON + 60_000], NOON, 12_000, true)).toEqual([0, 12_000])
  })
})

describe('isLive', () => {
  it('tells a publish of the last minute from one of earlier in the day', () => {
    expect(isLive(NOON - 1000, NOON)).toBe(true)
    expect(isLive(NOON - 61_000, NOON)).toBe(false)
  })

  it('takes the first publish of the day for history, though it is replayed at once', () => {
    const earliest = NOON - 3_600_000
    expect(showDelays([earliest], NOON, 10_000)).toEqual([0])
    expect(isLive(earliest, NOON)).toBe(false)
  })
})

describe('replayedTime', () => {
  it('reaches each publish when its delay has passed', () => {
    const morning = [NOON - 240 * MINUTE, NOON - 120 * MINUTE, NOON - 60 * MINUTE]
    const delays = showDelays(morning, NOON, 16_000)
    morning.forEach((time, index) => expect(replayedTime(morning[0], NOON, delays[index], 16_000)).toBeCloseTo(time))
  })

  it('never goes past now', () => {
    expect(replayedTime(NOON - 60 * MINUTE, NOON, 99_000, 16_000)).toBe(NOON)
  })
})

describe('hourOf', () => {
  it('gives the hour with its minutes as a fraction', () => {
    expect(hourOf(new Date(2026, 10, 21, 14, 30).getTime())).toBe(14.5)
  })
})
