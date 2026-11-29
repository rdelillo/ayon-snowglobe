import type { Publish } from './snowglobe'

/** A moment of the day worth telling: the version that made it, when, and what to say of it. Never about who. */
export interface Moment {
  id: string
  at: number
  text: string
}

/** The versions of the day that count as a round number. */
const ROUND_NUMBERS = [10, 50, 100, 250, 500]

/**
 * The moments of a day, in the order they happened: its first version, the first of each department,
 * and each version that makes a round number. `publishes` are the whole of what is told, in the order they were published.
 */
export function momentsOf(publishes: Publish[]): Moment[] {
  const moments: Moment[] = []
  const opened = new Set<string>()
  publishes.forEach(({ id, publishedAt: at, taskType }, nth) => {
    if (nth === 0) moments.push({ id, at, text: taskType ? `First version of the day, from ${taskType}` : 'First version of the day' })
    else if (taskType && !opened.has(taskType)) moments.push({ id, at, text: `${taskType} publishes its first version` })
    if (taskType) opened.add(taskType)
    if (ROUND_NUMBERS.includes(nth + 1)) moments.push({ id, at, text: `${nth + 1}th version of the day` })
  })
  return moments
}
