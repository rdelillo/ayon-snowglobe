// What this browser remembers of the villages seen today: how many versions each held when the player left it.
// Nothing is asked of AYON for it, and nothing is kept from one day to the next.

/** A village as the player last saw it. */
export interface Seen {
  /** When they left it, by this computer's clock: to be shown. */
  at: number
  /** How many versions the day counted then, in the whole project. */
  made: number
  /** When the latest of those versions was published, by AYON's clock: what came after is new. */
  upTo: number
}

/** A value this browser keeps under `key`, or null: a browser may refuse to keep anything. `forTab`: kept for the tab only. */
export function stored(key: string, forTab = false): string | null {
  try {
    return (forTab ? sessionStorage : localStorage).getItem(key)
  } catch {
    return null
  }
}

/** Keep `value` under `key`, or forget what was kept when there is none. A browser that refuses simply keeps nothing. */
export function store(key: string, value: string | undefined, forTab = false) {
  try {
    const place = forTab ? sessionStorage : localStorage
    if (value === undefined) place.removeItem(key)
    else place.setItem(key, value)
  } catch {
    // Not kept, and that is all.
  }
}

const KEY = 'village-seen'
const today = () => new Date().toDateString()

/** The villages seen today, by project. A browser may refuse to remember: then none was seen. */
export function recall(): Record<string, Seen> {
  try {
    const kept = JSON.parse(stored(KEY) ?? '{}')
    return kept.day === today() ? (kept.villages ?? {}) : {}
  } catch {
    return {}
  }
}

/** Remember how a village stood when the player left it. */
export function remember(project: string, seen: Seen) {
  store(KEY, JSON.stringify({ day: today(), villages: { ...recall(), [project]: seen } }))
}
