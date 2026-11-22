import { recordPublish, removePublish, type Publish, type Village } from '../model/village'
import { fetchPublishesById, fetchPublishesSince } from './api'
import { listen, type LiveEvent } from './live'
import type { Session } from './session'

export const CREATED = 'entity.version.created'
const STATUS_CHANGED = 'entity.version.status_changed'
const DELETED = 'entity.version.deleted'
const ACTIVITY = 'activity.created'

/** What to report about a version, besides the day's changes, when an event of this topic arrives. */
const MOMENTS: Record<string, Change['kind'] | undefined> = {
  [STATUS_CHANGED]: 'statusChanged',
  [ACTIVITY]: 'commented',
}

/** A lone publish shows up this fast: long enough for AYON to have been told what it was made from... */
const BATCH_MS = 1500
/** ...but during a burst, a tab asks the server at most once per this delay. */
const COOLDOWN_MS = 2000
/** Without live events (viewer.py), the server is asked this often for new versions, and this often for the whole day, which tells new statuses; a little before the newest known, not to miss one. */
const [POLL_NEW_MS, POLL_ALL_MS, POLL_OVERLAP_MS] = [15_000, 120_000, 60_000]
/** After a failed request, a tab leaves the server alone for this long, then asks once for the whole day. */
const [RETRY_MS, MOST_RETRY_MS] = [5000, 60_000]

/**
 * Something to show about a version.
 * - 'new', 'updated', 'removed': the publishes of the day changed.
 * - 'statusChanged', 'commented': someone just acted on a version, however old it is.
 */
export interface Change {
  kind: 'new' | 'updated' | 'removed' | 'statusChanged' | 'commented'
  publish: Publish
}

/**
 * Keep a village up to date: load its publishes, then follow live events.
 * `onChange` receives the changes one answer from AYON at a time:
 * the whole day first, even when it is empty, then each live batch. `onTrouble` is told each time AYON fails to answer,
 * before it is asked again. Returns a function that stops.
 */
export function followVillage(session: Session, village: Village, onChange: (changes: Change[]) => void, onTrouble: (error: Error) => void = () => {}): () => void {
  /** Versions to ask AYON about, with what just happened to each. */
  const pending = new Map<string, Set<Change['kind']>>()
  let queue = Promise.resolve()
  let lastFetch = 0
  let failures = 0
  let retry: ReturnType<typeof setTimeout> | undefined
  let stopped = false

  const record = (publishes: Publish[]): Change[] =>
    publishes.flatMap((publish) => {
      const kind = recordPublish(village, publish)
      return kind === 'ignored' ? [] : [{ kind, publish }]
    })

  // One request at a time, so answers apply in order.
  // Any failure ends in a single retry: a full catch-up, however many requests failed meanwhile.
  const enqueue = (fetchChanges: () => Promise<Change[]>, isWholeDay = false) => {
    queue = queue
      .then(async () => {
        if (stopped || retry) return
        lastFetch = Date.now()
        const changes = await fetchChanges()
        failures = 0
        // The whole day is told even when empty: it says that AYON has answered.
        if (!stopped && (changes.length || isWholeDay)) onChange(changes)
      })
      .catch((error: Error) => {
        if (!stopped) onTrouble(error)
        // Each failure in a row waits twice as long, up to a minute: a server in trouble is left alone.
        retry ??= setTimeout(
          () => {
            retry = undefined
            catchUp()
          },
          Math.min(MOST_RETRY_MS, RETRY_MS * 2 ** failures++),
        )
      })
  }

  const catchUp = () =>
    enqueue(async () => {
      const changes = record(await fetchPublishesSince(session, village.project, village.since))
      // AYON answers again: time to ask about the versions set aside while it did not.
      if (pending.size) resolvePending()
      return changes
    }, true)

  const resolvePending = () => {
    const events = new Map(pending)
    pending.clear()
    enqueue(async () => {
      const publishes = await fetchPublishesById(session, village.project, [...events.keys()]).catch((error) => {
        // Set the versions aside until the catch-up this failure leads to has gone through.
        for (const [id, moments] of events) pending.set(id, new Set([...moments, ...(pending.get(id) ?? [])]))
        throw error
      })
      return [
        ...record(publishes),
        ...publishes.flatMap((publish) => [...(events.get(publish.id) ?? [])].map((kind) => ({ kind, publish }))),
      ]
    })
  }

  /** Ask about a version soon; `moment` is what to report about it besides the day's changes. */
  const ask = (id: string, moment?: Change['kind']) => {
    if (pending.size === 0) {
      setTimeout(resolvePending, Math.max(BATCH_MS, lastFetch + COOLDOWN_MS - Date.now()))
    }
    const moments = pending.get(id) ?? new Set()
    if (moment) moments.add(moment)
    pending.set(id, moments)
  }

  // From viewer.py, no live events: the server is asked every so often, lightly for what is new, now and then for all.
  if (session.remote) {
    const newest = () => Math.max(village.since, ...village.publishes.map((publish) => publish.publishedAt)) - POLL_OVERLAP_MS
    const light = setInterval(() => enqueue(async () => record(await fetchPublishesSince(session, village.project, newest()))), POLL_NEW_MS)
    const whole = setInterval(catchUp, POLL_ALL_MS)
    catchUp()
    return () => {
      stopped = true
      clearTimeout(retry)
      clearInterval(light)
      clearInterval(whole)
    }
  }

  const stopListening = listen(session, village.project, [CREATED, STATUS_CHANGED, DELETED, ACTIVITY], {
    onOpen: catchUp,
    onEvent: ({ topic, summary }) => {
      const version = topic === ACTIVITY ? commentedVersion(summary) : summary.entityId
      if (!version) return
      if (topic === DELETED) {
        const removed = removePublish(village, version)
        if (removed) onChange([{ kind: 'removed', publish: removed }])
      } else {
        ask(version, MOMENTS[topic])
      }
    },
  })

  return () => {
    stopped = true
    clearTimeout(retry)
    stopListening()
  }
}

/** The version a comment was written on, if the activity is a comment on a version. */
function commentedVersion(summary: LiveEvent['summary']): string | undefined {
  if (summary.activity_type !== 'comment') return undefined
  const origin = summary.references?.find((reference) => reference.reference_type === 'origin')
  return origin?.entity_type === 'version' ? origin.entity_id : undefined
}
