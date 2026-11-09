// What this browser remembers of the villages seen today: how many presents each held when the player left it.
// Nothing is asked of AYON for it, and nothing is kept from one day to the next.

/** A village as the player last saw it. */
export interface Seen {
  /** When they left it, by this computer's clock: to be shown. */
  at: number
  /** How many presents the day counted then, in the whole project. */
  made: number
  /** When the latest of those presents was published, by AYON's clock: what came after is new. */
  upTo: number
}

const KEY = 'village-seen'
const today = () => new Date().toDateString()

/** The villages seen today, by project. A browser may refuse to remember: then none was seen. */
export function recall(): Record<string, Seen> {
  try {
    const kept = JSON.parse(localStorage.getItem(KEY) ?? '{}')
    return kept.day === today() ? (kept.villages ?? {}) : {}
  } catch {
    return {}
  }
}

/** Remember how a village stood when the player left it. */
export function remember(project: string, seen: Seen) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ day: today(), villages: { ...recall(), [project]: seen } }))
  } catch {
    // Not remembered, and that is all.
  }
}
