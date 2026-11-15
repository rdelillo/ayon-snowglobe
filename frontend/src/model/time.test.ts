import { describe, expect, it } from 'vitest'
import { busiestDay, busiestHour, courseOf, darkness, fileName, hourOf, isLive, midnightsOf, replayedTime, replayLength, shareOf, showDelays } from './time'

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

describe('fileName', () => {
  it('names a file by the clock of the reader, with no character a file name may not hold', () => {
    expect(fileName('sim_series · today in /sq01/sh010', new Date(2026, 10, 23, 9, 5))).toBe('sim_series · today in -sq01-sh010 2026-11-23 09h05')
  })
})

describe('busiestDay', () => {
  it('is the day with the most, and none on a tie', () => {
    const at = (date: number, hour: number) => new Date(2026, 10, date, hour).getTime()
    expect(busiestDay([at(20, 9), at(21, 9), at(21, 17), at(22, 11)])).toEqual({ day: new Date(2026, 10, 21).getTime(), count: 2 })
    expect(busiestDay([at(20, 9), at(21, 9)])).toBeUndefined()
  })
})

describe('busiestHour', () => {
  it('is the hour with the most, and none on a tie', () => {
    const at = (hour: number, minute = 0) => new Date(2026, 10, 23, hour, minute).getTime()
    expect(busiestHour([at(9), at(14, 5), at(14, 50), at(15)])).toEqual({ hour: 14, count: 2 })
    expect(busiestHour([at(9), at(14)])).toBeUndefined()
    expect(busiestHour([])).toBeUndefined()
  })
})

describe('shareOf', () => {
  it('is the way back of replayedTime', () => {
    const morning = [NOON - 90 * MINUTE, NOON - 60 * MINUTE, NOON - 2 * MINUTE]
    const course = courseOf(morning, NOON)
    for (const elapsed of [0, 3_000, 8_000, 16_000]) expect(shareOf(course, replayedTime(course, elapsed, 16_000))).toBeCloseTo(elapsed / 16_000)
  })
})

describe('midnightsOf', () => {
  it('lists the midnights between the first moment and the last, one per cut gap', () => {
    const monday = new Date(2026, 10, 23, 15).getTime()
    const course = courseOf([monday], new Date(2026, 10, 25, 9).getTime())
    expect(midnightsOf(course).map(({ at }) => at)).toEqual([new Date(2026, 10, 25).getTime()])
    expect(midnightsOf(courseOf([monday], monday + 3_600_000))).toEqual([])
  })

  it('keeps, of midnights squeezed together by a cut gap, the last', () => {
    const friday = new Date(2026, 10, 20, 18).getTime()
    const monday = new Date(2026, 10, 23, 9).getTime()
    const course = courseOf([friday, monday, monday + 3_600_000], monday + 4 * 3_600_000)
    expect(midnightsOf(course).map(({ at }) => at)).toEqual([new Date(2026, 10, 23).getTime()])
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

describe('replayLength', () => {
  it('gives each version time enough to be followed, between ten seconds and the most allowed', () => {
    expect(replayLength(2, 45_000)).toBe(10_000)
    expect(replayLength(46, 45_000)).toBe(32_200)
    expect(replayLength(842, 45_000)).toBe(45_000)
  })
})
