/** Rules about time: replaying the day, and the light of the hour. Pure, like the rest of the model. */

/**
 * A publish older than this is history: it is replayed instead of being shown at once.
 * A full minute, so that a clock a little ahead of the server's does not turn live publishes into history.
 */
const LIVE_MS = 60_000

/** In a replay, a stretch without any publish longer than this is cut down to it: nobody watches an empty hour. */
const MOST_GAP_MS = 5 * 60_000

/**
 * How long a replay of `count` presents lasts, in milliseconds: time enough to follow each one,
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
const reached = (moments: number[], where: number) => Math.max(0, moments.filter((moment) => moment <= where).length - 1)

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

/** An hour of the day, from 0 to 23, and how many publishes it saw. */
export interface HourCount {
  hour: number
  count: number
}

/**
 * How many publishes each hour of the day saw, from the hour of the first publish to that of `upTo`,
 * leaving out what was published after `upTo`. Without any publish by then, no hour at all.
 * Hours are the reader's own: on the day clocks change, an hour may be missing or count for two.
 */
export function byHour(publishedAt: number[], upTo: number): HourCount[] {
  const hours = publishedAt.filter((time) => time <= upTo).map((time) => new Date(time).getHours())
  if (!hours.length) return []
  const [first, last] = [Math.min(...hours), new Date(upTo).getHours()]
  return Array.from({ length: last - first + 1 }, (_, nth) => ({ hour: first + nth, count: hours.filter((hour) => hour === first + nth).length }))
}

/**
 * The hours without a gap that end with the last hour to see a publish: from the first of them to the last, both included.
 * Nothing to tell of a single hour.
 */
export function steadyRun(hours: HourCount[]): { from: number; to: number } | undefined {
  const busy = hours.map(({ count }) => count > 0)
  const last = busy.lastIndexOf(true)
  const first = busy.lastIndexOf(false, last) + 1
  return last > first ? { from: hours[first].hour, to: hours[last].hour } : undefined
}

/** An hour of the day as the reader's clock shows its start: 9 is '09:00', and 24 is midnight. */
export const clockOf = (hour: number) => hourAt(new Date(2000, 0, 1, hour).getTime())
