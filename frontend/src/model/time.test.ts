import { describe, expect, it } from 'vitest'
import { byHour, clockOf, courseOf, darkness, hourAt, hourOf, isLive, replayedTime, replayLength, showDelays, steadyRun } from './time'

const MINUTE = 60_000
const NOON = 12 * 60 * MINUTE

describe('showDelays', () => {
  it('shows a live publish at once', () => {
    expect(showDelays([NOON - 1000], NOON, 15_000)).toEqual([0])
  })

  it('replays older publishes in order, squeezed into the replay time', () => {
    const morning = [NOON - 8 * MINUTE, NOON - 4 * MINUTE, NOON - 2 * MINUTE]
    expect(showDelays(morning, NOON, 16_000)).toEqual([0, 8000, 12_000])
  })

  it('cuts a long stretch without a publish down to five minutes', () => {
    // Three hours of nothing between the two, then five minutes to now: 5 + 5 minutes of replay.
    expect(showDelays([NOON - 185 * MINUTE, NOON - 5 * MINUTE], NOON, 10_000)).toEqual([0, 5000])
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
    expect(first).toBe(0)
    expect(second).toBeCloseTo(6000, -2)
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
    morning.forEach((time, index) => expect(replayedTime(courseOf(morning, NOON), delays[index], 16_000)).toBeCloseTo(time))
  })

  it('runs on from a publish for five minutes, then jumps to the next', () => {
    const course = courseOf([NOON - 185 * MINUTE, NOON - 5 * MINUTE], NOON)
    expect(replayedTime(course, 4000, 10_000)).toBe(NOON - 181 * MINUTE)
    expect(replayedTime(course, 5000, 10_000)).toBe(NOON - 5 * MINUTE)
  })

  it('is at each publish the instant it is due, also after a gap was cut and with awkward numbers', () => {
    const day = [NOON - 317 * MINUTE, NOON - 301 * MINUTE, NOON - 97 * MINUTE, NOON - 31 * MINUTE, NOON - 7 * MINUTE]
    const delays = showDelays(day, NOON, 30_000)
    day.forEach((time, index) => expect(replayedTime(courseOf(day, NOON), delays[index], 30_000)).toBeCloseTo(time, 0))
  })

  it('never goes past now', () => {
    expect(replayedTime(courseOf([NOON - 60 * MINUTE], NOON), 99_000, 16_000)).toBe(NOON)
  })
})

describe('hourOf', () => {
  it('gives the hour with its minutes as a fraction', () => {
    expect(hourOf(new Date(2026, 10, 21, 14, 30).getTime())).toBe(14.5)
  })
})

describe('byHour', () => {
  const at = (hour: number, minute = 0) => new Date(2026, 10, 21, hour, minute).getTime()

  it('counts the publishes of each hour, from the first to now, empty hours included', () => {
    expect(byHour([at(9, 5), at(9, 50), at(11, 0)], at(12, 30))).toEqual([
      { hour: 9, count: 2 },
      { hour: 10, count: 0 },
      { hour: 11, count: 1 },
      { hour: 12, count: 0 },
    ])
  })

  it('leaves out what came after the moment asked for', () => {
    expect(byHour([at(9, 5), at(11, 0)], at(10, 10))).toEqual([
      { hour: 9, count: 1 },
      { hour: 10, count: 0 },
    ])
  })

  it('has no hour to show before the first publish', () => {
    expect(byHour([], at(12))).toEqual([])
    expect(byHour([at(11)], at(10))).toEqual([])
  })
})

describe('steadyRun', () => {
  const hours = (...counts: number[]) => counts.map((count, nth) => ({ hour: 9 + nth, count }))

  it('is the stretch of hours without a gap that ends with the last busy one', () => {
    expect(steadyRun(hours(2, 0, 1, 3, 4, 0))).toEqual({ from: 11, to: 13 })
    expect(steadyRun(hours(1, 1, 1))).toEqual({ from: 9, to: 11 })
  })

  it('is nothing for a single hour, or without any', () => {
    expect(steadyRun(hours(1, 0, 5))).toBeUndefined()
    expect(steadyRun(hours(0, 0))).toBeUndefined()
    expect(steadyRun([])).toBeUndefined()
  })
})

describe('clockOf', () => {
  it('writes an hour as a clock shows it', () => {
    expect([clockOf(9), clockOf(14)]).toEqual([hourAt(new Date(2026, 10, 21, 9).getTime()), hourAt(new Date(2026, 10, 21, 14).getTime())])
    expect(clockOf(24)).toBe(clockOf(0))
  })
})

describe('replayLength', () => {
  it('gives each present time enough to be followed, between ten seconds and the most allowed', () => {
    expect(replayLength(2, 45_000)).toBe(10_000)
    expect(replayLength(46, 45_000)).toBe(32_200)
    expect(replayLength(842, 45_000)).toBe(45_000)
  })
})
