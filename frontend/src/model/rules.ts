import type { Publish } from './village'

/** How a studio's pipeline shows in the village: the addon's settings, plus the project's statuses. */
export interface Rules {
  /** A version published from a task of one of these types is an ingest. */
  ingestTaskTypes: string[]
  /** A version set to one of these statuses is delivered. */
  deliveredStatuses: string[]
  /** Regular expression matching the render farm machines; empty when there is no farm. */
  farmMachines: string
  /** The statuses the project marks as blocked: a version set to one of them is sent back. */
  blockedStatuses: string[]
}

/** How a new version reaches the church. */
export type Arrival = 'zipline' | 'parachute' | 'harvest'

export function arrivalOf(publish: Pick<Publish, 'taskType' | 'machine'>, rules: Rules): Arrival {
  if (publish.machine && matches(rules.farmMachines, publish.machine)) return 'harvest'
  if (publish.taskType && rules.ingestTaskTypes.includes(publish.taskType)) return 'parachute'
  return 'zipline'
}

/** What a change of status means for a version. */
export type Fate = 'delivered' | 'sentBack' | 'kept'

export function fateOf(status: string, rules: Rules): Fate {
  if (rules.deliveredStatuses.includes(status)) return 'delivered'
  if (rules.blockedStatuses.includes(status)) return 'sentBack'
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
