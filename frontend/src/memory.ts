// What this browser remembers of the snow globes seen today: up to which version the player saw each.
// Nothing is asked of AYON for it, and nothing is kept from one day to the next.

/** A snow globe as the player last saw it. */
export interface Seen {
  /** When they left it, by this computer's clock: to be shown. */
  at: number
  /** When the latest of those versions was published, by AYON's clock: what came after is new. */
  upTo: number
}

/** A value this browser keeps under `key`, or null: a browser may refuse to keep anything. */
export function stored(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

/** Keep `value` under `key`, or forget what was kept when there is none. A browser that refuses simply keeps nothing. */
export function store(key: string, value: string | undefined) {
  try {
    if (value === undefined) localStorage.removeItem(key)
    else localStorage.setItem(key, value)
  } catch {
    // Not kept, and that is all.
  }
}

const KEY = 'snowglobe-seen'
const today = () => new Date().toDateString()

/** The snow globes seen today, by project. A browser may refuse to remember: then none was seen. */
export function recall(): Record<string, Seen> {
  try {
    const kept = JSON.parse(stored(KEY) ?? '{}')
    return kept.day === today() ? (kept.snowGlobes ?? {}) : {}
  } catch {
    return {}
  }
}

/** Remember how a snow globe stood when the player left it. */
export function remember(project: string, seen: Seen) {
  store(KEY, JSON.stringify({ day: today(), snowGlobes: { ...recall(), [project]: seen } }))
}
