import { recordPublish, removePublish, type Publish, type Village } from '../model/village'
import { fetchPublishesById, fetchPublishesSince } from './api'
import { listen } from './live'
import type { Session } from './session'

const CREATED = 'entity.version.created'
const STATUS_CHANGED = 'entity.version.status_changed'
const DELETED = 'entity.version.deleted'

/** A lone publish shows up this fast... */
const BATCH_MS = 250
/** ...but during a burst, a tab asks the server at most once per this delay. */
const COOLDOWN_MS = 2000
const RETRY_MS = 5000

export interface Change {
  kind: 'new' | 'updated' | 'removed'
  publish: Publish
}

/**
 * Keep a village up to date: load its publishes, then follow live events.
 * `onChange` receives what was added, refreshed or removed, one answer from AYON at a time:
 * the whole day first, then each live publish. Returns a function that stops.
 */
export function followVillage(session: Session, village: Village, onChange: (changes: Change[]) => void): () => void {
  const pending = new Set<string>()
  let queue = Promise.resolve()
  let lastFetch = 0
  let stopped = false

  const record = (publishes: Publish[]) => {
    const changes: Change[] = []
    for (const publish of publishes) {
      const kind = recordPublish(village, publish)
      if (kind !== 'ignored') changes.push({ kind, publish })
    }
    if (changes.length) onChange(changes)
  }

  // One request at a time, so answers apply in order. Any failure ends in a full catch-up.
  const enqueue = (fetchPublishes: () => Promise<Publish[]>) => {
    queue = queue
      .then(async () => {
        if (stopped) return
        lastFetch = Date.now()
        const publishes = await fetchPublishes()
        if (!stopped) record(publishes)
      })
      .catch(() => void setTimeout(catchUp, RETRY_MS))
  }

  const catchUp = () => enqueue(() => fetchPublishesSince(session, village.project, village.since))

  const resolvePending = () => {
    const ids = [...pending]
    pending.clear()
    enqueue(() => fetchPublishesById(session, village.project, ids))
  }

  const stopListening = listen(session, village.project, [CREATED, STATUS_CHANGED, DELETED], {
    onOpen: catchUp,
    onEvent: ({ topic, summary }) => {
      if (topic === DELETED) {
        const removed = removePublish(village, summary.entityId)
        if (removed) onChange([{ kind: 'removed', publish: removed }])
        return
      }
      if (pending.size === 0) {
        setTimeout(resolvePending, Math.max(BATCH_MS, lastFetch + COOLDOWN_MS - Date.now()))
      }
      pending.add(summary.entityId)
    },
  })

  return () => {
    stopped = true
    stopListening()
  }
}
