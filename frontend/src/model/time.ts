/** Rules about time: replaying the day, and the light of the hour. Pure, like the rest of the model. */

/**
 * A publish older than this is history: it is replayed instead of being shown at once.
 * A full minute, so that a clock a little ahead of the server's does not turn live publishes into history.
 */
const LIVE_MS = 60_000

/**
 * How long to wait before showing each publish, given when it was made.
 * Live publishes show at once. Older ones are replayed in order, squeezed into `replayMs`.
 * When the day is seen again on request, `isAllReplayed`: the publishes of this very minute too.
 */
export function showDelays(publishedAt: number[], now: number, replayMs: number, isAllReplayed = false): number[] {
  const isReplayed = (time: number) => isAllReplayed || !isLive(time, now)
  const start = Math.min(...publishedAt.filter(isReplayed))
  // Never longer than the replay, even for a publish stamped by a clock ahead of this one.
  return publishedAt.map((time) => (isReplayed(time) ? Math.min(replayMs, ((time - start) / (now - start || 1)) * replayMs) : 0))
}

/**
 * The moment of the day a replay has reached, `elapsedMs` after it began: the replay runs
 * from the first publish it shows, at `start`, to `now`, in `replayMs`. The other way round of `showDelays`.
 */
export function replayedTime(start: number, now: number, elapsedMs: number, replayMs: number): number {
  return Math.min(now, start + (elapsedMs / replayMs) * (now - start))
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
