/** Rules about time: replaying the day, and the light of the hour. Pure, like the rest of the model. */

/**
 * A publish older than this is history: it is replayed instead of being shown at once.
 * A full minute, so that a clock a little ahead of the server's does not turn live publishes into history.
 */
const LIVE_MS = 60_000

/** In a replay, a stretch without any publish longer than this is cut down to it: nobody watches an empty hour. */
const MOST_GAP_MS = 5 * 60_000

/**
 * How long a replay of `count` versions lasts, in milliseconds: time enough to follow each one,
 * never less than ten seconds, never more than `most`.
 */
export function replayLength(count: number, most: number): number {
  return Math.min(most, Math.max(10_000, count * 700))
}

/**
 * The course of a replay: the moments it goes through, from the first publish replayed to now,
 * and how far along the replay each one lies, in milliseconds of the day, once the long gaps are cut.
 */
export interface Course {
  times: number[]
  marks: number[]
}

export function courseOf(replayed: number[], now: number): Course {
  const times = [...replayed.filter((time) => time < now).sort((a, b) => a - b), now]
  const marks = [0]
  for (let nth = 1; nth < times.length; nth++) marks.push(marks[nth - 1] + Math.min(MOST_GAP_MS, times[nth] - times[nth - 1]))
  return { times, marks }
}

/** The last moment of a course that lies at or before `where`: `where` is a time of day, or a mark along the replay. */
function reached(moments: number[], where: number): number {
  // The moments are in order: found by halves.
  let [low, high] = [0, moments.length]
  while (low < high) {
    const middle = (low + high) >> 1
    if (moments[middle] <= where) low = middle + 1
    else high = middle
  }
  return Math.max(0, low - 1)
}

/**
 * How long to wait before showing each publish, given when it was made.
 * Live publishes show at once. Older ones are replayed in order, squeezed into `replayMs`, long gaps cut.
 * When the day is seen again on request, `isAllReplayed`: the publishes of this very minute too.
 */
export function showDelays(publishedAt: number[], now: number, replayMs: number, isAllReplayed = false): number[] {
  const isReplayed = (time: number) => isAllReplayed || !isLive(time, now)
  const { times, marks } = courseOf(publishedAt.filter(isReplayed), now)
  const length = marks[marks.length - 1] || 1
  // A publish stamped by a clock ahead of this one comes last, with the end of the replay.
  return publishedAt.map((time) => (isReplayed(time) ? (marks[reached(times, time)] / length) * replayMs : 0))
}

/**
 * The moment of the day a replay has reached, `elapsedMs` after it began. The other way round of `showDelays`:
 * the clock runs on from each publish, and where a long gap was cut, jumps to the next one.
 */
export function replayedTime({ times, marks }: Course, elapsedMs: number, replayMs: number): number {
  const length = marks[marks.length - 1]
  const mark = Math.min(length, (elapsedMs / replayMs) * length)
  // A hair further, so that the instant a publish is due is not mistaken, by rounding, for just before it.
  const last = reached(marks, mark + 1e-6)
  if (last === times.length - 1) return times[last]
  return Math.min(times[last + 1], times[last] + (mark - marks[last]))
}

/**
 * How far along a replay a moment of the day lies, from 0 to 1: the other way round of `replayedTime`.
 * A moment within a gap that was cut lies where the gap was cut.
 */
export function shareOf({ times, marks }: Course, time: number): number {
  const length = marks[marks.length - 1] || 1
  const last = reached(times, time)
  if (last === times.length - 1) return marks[last] / length
  return (marks[last] + Math.min(time - times[last], marks[last + 1] - marks[last])) / length
}

/**
 * The midnights a course goes through, each with how far along the replay it lies. Several that a cut gap squeezes
 * together, as over a quiet weekend, are one: the last, the day the replay goes on into.
 */
export function midnightsOf(course: Course): { at: number; share: number }[] {
  const { times } = course
  const midnights: { at: number; share: number }[] = []
  const day = new Date(times[0])
  // Set again each day: where the clocks change at midnight, a day can start at one o'clock.
  for (day.setHours(24, 0, 0, 0); day.getTime() < times[times.length - 1]; day.setHours(24, 0, 0, 0)) {
    const share = shareOf(course, day.getTime())
    if (midnights.length && share - midnights[midnights.length - 1].share < CLOSE_SHARE) midnights.pop()
    midnights.push({ at: day.getTime(), share })
  }
  return midnights
}

/** Two midnights closer than this share of a replay are drawn as one. */
const CLOSE_SHARE = 0.03

/** The hour of the day that saw the most of these moments, and how many: none when two hours tie. */
export function busiestHour(times: number[]): { hour: number; count: number } | undefined {
  const byHour = new Map<number, number>()
  for (const time of times) byHour.set(new Date(time).getHours(), (byHour.get(new Date(time).getHours()) ?? 0) + 1)
  const [first, second] = [...byHour].sort(([, one], [, other]) => other - one)
  if (!first || (second && second[1] === first[1])) return undefined
  return { hour: first[0], count: first[1] }
}

/** The day that saw the most of these moments, as its midnight, and how many: none when two days tie. */
export function busiestDay(times: number[]): { day: number; count: number } | undefined {
  const byDay = new Map<number, number>()
  for (const time of times) {
    const day = new Date(time).setHours(0, 0, 0, 0)
    byDay.set(day, (byDay.get(day) ?? 0) + 1)
  }
  const [first, second] = [...byDay].sort(([, one], [, other]) => other - one)
  if (!first || (second && second[1] === first[1])) return undefined
  return { day: first[0], count: first[1] }
}

/** A number on two digits: '07'. */
export const twoDigits = (value: number) => String(value).padStart(2, '0')

/** A name and the moment, as a file may be called by the reader's clock: 'sim_series 2026-11-23 09h11', any character a file name may not hold made a dash. */
export function fileName(name: string, at: Date): string {
  const stamp = `${at.getFullYear()}-${twoDigits(at.getMonth() + 1)}-${twoDigits(at.getDate())} ${twoDigits(at.getHours())}h${twoDigits(at.getMinutes())}`
  return `${name.replace(/[\\/:*?"<>|]/g, '-')} ${stamp}`
}

/** The hour of the day at a moment, with its minutes as a fraction: 14.5 at half past two. */
export function hourOf(time: number): number {
  const date = new Date(time)
  return date.getHours() + date.getMinutes() / 60
}

/** A moment as the reader's clock shows it: '14:05'. */
export const hourAt = (time: number) => new Date(time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })

/** Whether a publish was made just now, and not earlier in the day. */
export function isLive(publishedAt: number, now: number): boolean {
  return now - publishedAt <= LIVE_MS
}

const DAWN = [5, 7]
const DUSK = [18, 21]

/** How dark it is at a given hour of the day: 0 in daylight, 1 at night, in between at dawn and dusk. */
export function darkness(hour: number): number {
  if (hour < DAWN[0] || hour >= DUSK[1]) return 1
  if (hour < DAWN[1]) return (DAWN[1] - hour) / (DAWN[1] - DAWN[0])
  if (hour < DUSK[0]) return 0
  return (hour - DUSK[0]) / (DUSK[1] - DUSK[0])
}
