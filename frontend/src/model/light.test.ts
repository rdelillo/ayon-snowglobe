import { describe, expect, it } from 'vitest'
import { DAY_HOUR, hourTowards, lightHour, moodAt, nextLight, NIGHT_HOUR, ofDay } from './light'

describe('nextLight', () => {
  it('goes from the live light to the opposite of what the hour shows', () => {
    expect(nextLight('live', 14)).toBe('night')
    expect(nextLight('live', 23)).toBe('day')
    expect(nextLight('live', 3)).toBe('day')
  })

  it('comes back to live from the opposite held, and never to a light that looks the same', () => {
    // By day: live, night, live; a day held from the night before goes to night, not to a live that is day too.
    expect(nextLight('night', 14)).toBe('live')
    expect(nextLight('day', 14)).toBe('night')
    // By night: live, day, live; a night held goes to day.
    expect(nextLight('day', 23)).toBe('live')
    expect(nextLight('night', 23)).toBe('day')
  })

  it('always changes what is seen', () => {
    for (const hour of [0, 6.5, 9, 12, 18.5, 20, 23]) {
      for (const mode of ['live', 'day', 'night'] as const) {
        const next = nextLight(mode, hour)
        const [before, after] = [moodAt(lightHour(mode, hour)).darkness, moodAt(lightHour(next, hour)).darkness]
        expect(Math.abs(after - before)).toBeGreaterThanOrEqual(0.5)
      }
    }
  })
})

describe('lightHour', () => {
  it('holds the hour to day or night, or lets it go', () => {
    expect(lightHour('day', 2)).toBe(DAY_HOUR)
    expect(lightHour('night', 12)).toBe(NIGHT_HOUR)
    expect(lightHour('live', 9.25)).toBe(9.25)
  })
})

describe('moodAt', () => {
  it('is day at the hour held as day, night at the hour held as night', () => {
    expect(moodAt(DAY_HOUR).darkness).toBe(0)
    expect(moodAt(NIGHT_HOUR).darkness).toBe(1)
  })

  it('has the sun in the east in the morning, in the west in the evening, and always over the horizon', () => {
    expect(moodAt(8).from[0]).toBeGreaterThan(0.5)
    expect(moodAt(17).from[0]).toBeLessThan(-0.5)
    for (let hour = 0; hour < 24; hour += 0.25) {
      const { from } = moodAt(hour)
      expect(Math.hypot(...from)).toBeCloseTo(1)
      expect(from[1]).toBeGreaterThan(0.25)
    }
  })

  it('is warmer at the golden hour than at midday, and blue under the moon', () => {
    const [noon, golden, night] = [moodAt(12.5).key, moodAt(18).key, moodAt(1).key]
    expect(golden[0] - golden[2]).toBeGreaterThan(noon[0] - noon[2])
    expect(night[2]).toBeGreaterThan(night[0])
  })

  it('never jumps: a minute changes little, round the whole clock', () => {
    for (let hour = 0; hour < 24; hour += 1 / 60) {
      const [one, other] = [moodAt(hour), moodAt(hour + 1 / 60)]
      expect(Math.abs(one.strength - other.strength)).toBeLessThan(0.05)
      expect(Math.abs(one.darkness - other.darkness)).toBeLessThan(0.02)
      expect(Math.hypot(...one.from.map((value, nth) => value - other.from[nth]))).toBeLessThan(0.06)
      expect(Math.hypot(...one.key.map((value, nth) => value - other.key[nth]))).toBeLessThan(0.03)
    }
  })

  it('is at its faintest while the moon takes over from the sun', () => {
    expect(moodAt(19.25).strength).toBeLessThan(0.5)
    expect(moodAt(5.65).strength).toBeLessThan(0.5)
  })
})

describe('hourTowards', () => {
  it('goes from day to night forwards, through the sunset, in a few seconds and without a jump', () => {
    let [hour, seconds] = [DAY_HOUR, 0]
    const passed: number[] = []
    while (Math.abs(hour - NIGHT_HOUR) > 0.01 && seconds < 20) {
      const next = hourTowards(hour, NIGHT_HOUR, 1 / 60)
      expect(ofDay(next - hour)).toBeLessThan(0.1)
      passed.push((hour = next))
      seconds += 1 / 60
    }
    expect(seconds).toBeGreaterThan(1.5)
    expect(seconds).toBeLessThan(6)
    expect(passed.some((each) => each > 18 && each < 19)).toBe(true)
  })

  it('takes the shorter way round the clock, over midnight too', () => {
    expect(hourTowards(23.5, 0.5, 0.1)).toBeGreaterThan(23.5)
    expect(ofDay(hourTowards(0.2, 23.8, 0.1) + 12)).toBeLessThan(12.2)
  })

  it('stays where it is asked to be, and reaches it', () => {
    expect(hourTowards(9, 9, 1)).toBe(9)
    expect(hourTowards(9, 9.001, 1)).toBeCloseTo(9.001)
  })
})
