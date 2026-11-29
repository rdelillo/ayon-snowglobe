import type { Publish } from './snowglobe'

/** How a studio's pipeline shows in the snow globe: read from the project itself, see `rulesOf`. */
export interface Rules {
  /** A version set to one of these statuses is sent back to where it was made. */
  sentBackStatuses: string[]
}

/** A status as the project defines it: AYON gives each a state, and the entities it applies to (all, when empty). */
export interface Status {
  name: string
  state?: string | null
  scope?: string[] | null
}

/** The applications that bring material in from outside: the Tray Publisher, and the editorial ones. */
export const INGEST_HOSTS = ['traypublisher', 'hiero', 'resolve', 'flame', 'premiere']
/** The application of AYON's Batch Delivery: each version it publishes is a delivery to the client. */
export const DELIVERY_HOST = 'batchdelivery'
/** Statuses whose name says the version came back to be done again. */
const SENT_BACK = /retake|reject|redo|change|kick|sent back|revis/i
/** Statuses that only mean the version was dropped. */
const DROPPED = /omit|cancel|skip/i
/** Machine names that say a render farm: render-042, farm-07, deadline-node3, blade12. */
const FARM = 'farm|render|deadline|blade'

/**
 * The rules of a project, with nothing to set up. Sent back: the statuses for versions named so, else those AYON
 * calls blocked, whatever they are for: On hold, in its default anatomy, is for folders and tasks, and a version
 * set to it is held all the same. A dropped status is not one.
 */
export function rulesOf(statuses: Status[]): Rules {
  const kept = statuses.filter(({ name }) => !DROPPED.test(name))
  const byName = kept.filter(({ name, scope }) => SENT_BACK.test(name) && (!scope?.length || scope.includes('version')))
  return { sentBackStatuses: (byName.length ? byName : kept.filter(({ state }) => state === 'blocked')).map(({ name }) => name) }
}

/** How a new version reaches the Studio. */
export type Arrival = 'road' | 'parachute' | 'harvest'

export function arrivalOf(publish: Pick<Publish, 'machine' | 'host'>): Arrival {
  if (publish.machine && matches(FARM, publish.machine)) return 'harvest'
  if (publish.host && INGEST_HOSTS.includes(publish.host)) return 'parachute'
  return 'road'
}

/** What became of a version: delivered when Batch Delivery published it, sent back by its status. */
export type Fate = 'delivered' | 'sentBack' | 'kept'

export function fateOf(publish: Pick<Publish, 'status' | 'host'>, rules: Rules): Fate {
  if (publish.host === DELIVERY_HOST) return 'delivered'
  if (rules.sentBackStatuses.includes(publish.status)) return 'sentBack'
  return 'kept'
}

/** An empty or invalid expression matches nothing. */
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

export function tallyOf(publishes: Pick<Publish, 'status' | 'host' | 'inReview'>[], rules: Rules): Tally {
  const fates = publishes.map((publish) => fateOf(publish, rules))
  return {
    made: publishes.length,
    inReview: publishes.filter((publish) => publish.inReview).length,
    sentBack: fates.filter((fate) => fate === 'sentBack').length,
    delivered: fates.filter((fate) => fate === 'delivered').length,
  }
}
