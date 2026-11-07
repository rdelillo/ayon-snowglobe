import { describe, expect, it } from 'vitest'
import { darkness, showDelays } from './time'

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
