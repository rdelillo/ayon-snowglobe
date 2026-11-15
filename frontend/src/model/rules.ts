import type { Publish } from './village'

/** How a studio's pipeline shows in the village: the addon's settings for the project. */
export interface Rules {
  /** A version published from a task of one of these types is an ingest. */
  ingestTaskTypes: string[]
  /** A version set to one of these statuses is delivered. */
  deliveredStatuses: string[]
  /** A version set to one of these statuses is sent back to where it was made. */
  sentBackStatuses: string[]
  /** Regular expression matching the render farm machines; empty when there is no farm. */
  farmMachines: string
  /** The hour the working day ends: a village left open then shows the card of the day. 24: never. */
  endOfDay: number
}

/** How a new version reaches the church. */
export type Arrival = 'road' | 'parachute' | 'harvest'

export function arrivalOf(publish: Pick<Publish, 'taskType' | 'machine'>, rules: Rules): Arrival {
  if (publish.machine && matches(rules.farmMachines, publish.machine)) return 'harvest'
  if (publish.taskType && rules.ingestTaskTypes.includes(publish.taskType)) return 'parachute'
  return 'road'
}

/** What a change of status means for a version. */
export type Fate = 'delivered' | 'sentBack' | 'kept'

export function fateOf(status: string, rules: Rules): Fate {
  if (rules.deliveredStatuses.includes(status)) return 'delivered'
  if (rules.sentBackStatuses.includes(status)) return 'sentBack'
  return 'kept'
}

/** An empty or invalid expression, typed by hand in the settings, matches nothing. */
function matches(expression: string, text: string): boolean {
  try {
    return expression !== '' && new RegExp(expression, 'i').test(text)
  } catch {
    return false
  }
}

/** How the day stands: versions published, those in a review session, sent back, and delivered. */
interface Tally {
  made: number
  inReview: number
  sentBack: number
  delivered: number
}

export function tallyOf(publishes: Pick<Publish, 'status' | 'inReview'>[], rules: Rules): Tally {
  const fates = publishes.map((publish) => fateOf(publish.status, rules))
  return {
    made: publishes.length,
    inReview: publishes.filter((publish) => publish.inReview).length,
    sentBack: fates.filter((fate) => fate === 'sentBack').length,
    delivered: fates.filter((fate) => fate === 'delivered').length,
  }
}
