// The stretch of time a snow globe shows: today as it goes, or the last day or week seen again, or today after the whole
// history of the snow globe, played from its first version.
import { hourAt } from './time'

export type Span = 'live' | 'day' | 'week' | 'all'

const DAY_MS = 24 * 60 * 60_000

/** How each span is offered, said in a sentence, and where it starts. */
/** `days`: how many days a span holds, for what is counted by the day, such as the size of a workshop. */
export const SPANS: Record<Span, { label: string; words: string; days: number; startAt: (now: number) => number }> = {
  live: { label: 'Live', words: 'today', days: 1, startAt: (now) => new Date(now).setHours(0, 0, 0, 0) },
  day: { label: 'Last day', words: 'in the last 24 hours', days: 1, startAt: (now) => now - DAY_MS },
  week: { label: 'Last week', words: 'in the last 7 days', days: 7, startAt: (now) => now - 7 * DAY_MS },
  // Since the start: the history of the snow globe, then today, as it goes.
  all: { label: 'Since the start', words: 'today', days: 1, startAt: (now) => new Date(now).setHours(0, 0, 0, 0) },
}

/** The clock of a moment, as a span shows it: the hour, and the day of the week over a week, in English as the rest. */
export function clockIn(span: Span, time: number): string {
  if (span !== 'week') return hourAt(time)
  return `${new Date(time).toLocaleDateString('en', { weekday: 'short' })} ${hourAt(time)}`
}
