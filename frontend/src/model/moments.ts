import type { Publish } from './village'

/** A moment of the day worth telling: when it happened, and what to say of it. Never about who. */
export interface Moment {
  at: number
  text: string
}

/** The presents of the day that count as a round number. */
const ROUND_NUMBERS = [10, 50, 100, 250, 500]
/** AYON tells at most this many publishes of a day: from there on, which came first is not known. */
const MOST_TOLD = 1000

/**
 * The moments of a day, in the order they happened: its first present, the first of each department,
 * and each present that makes a round number. `publishes` are in the order they were published.
 * A day too long to be told whole has no moments: its true first present is not known.
 */
export function momentsOf(publishes: Publish[]): Moment[] {
  if (publishes.length >= MOST_TOLD) return []
  const moments: Moment[] = []
  const opened = new Set<string>()
  publishes.forEach(({ publishedAt: at, taskType }, nth) => {
    if (nth === 0) moments.push({ at, text: taskType ? `First present of the day, from ${taskType}` : 'First present of the day' })
    else if (taskType && !opened.has(taskType)) moments.push({ at, text: `${taskType} sends its first present` })
    if (taskType) opened.add(taskType)
    if (ROUND_NUMBERS.includes(nth + 1)) moments.push({ at, text: `${nth + 1}th present of the day` })
  })
  return moments
}
