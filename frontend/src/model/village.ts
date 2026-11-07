/** A project seen as a village. Plain data and rules: no drawing, no network. */
export interface Village {
  project: string
  /** Only publishes made from this moment on are part of the village. */
  since: number
  publishes: Publish[]
}

/** A department (task type) with at least one task in the project. */
export interface Building {
  taskType: string
  color: string
  /** Share of its tasks that are in progress, from 0 to 1: how hard the department is working. */
  workload: number
}

/** One published version: the crate that travels from a building to the church. */
export interface Publish {
  id: string
  /** Null when the version was published outside any task. */
  taskType: string | null
  product: string
  folderPath: string
  version: number
  author: string
  status: string
  publishedAt: number
}

/**
 * Add a publish, or refresh it if its status changed.
 * 'ignored' means there is nothing new to show: too old, or already known as is.
 */
export function recordPublish(village: Village, publish: Publish): 'new' | 'updated' | 'ignored' {
  if (publish.publishedAt < village.since) return 'ignored'

  const index = village.publishes.findIndex((known) => known.id === publish.id)
  if (index >= 0) {
    if (village.publishes[index].status === publish.status) return 'ignored'
    village.publishes[index] = publish
    return 'updated'
  }
  village.publishes.push(publish)
  village.publishes.sort((a, b) => a.publishedAt - b.publishedAt)
  return 'new'
}

/** Forget a publish, typically a deleted version. Returns it if it was known. */
export function removePublish(village: Village, id: string): Publish | undefined {
  const index = village.publishes.findIndex((known) => known.id === id)
  return index >= 0 ? village.publishes.splice(index, 1)[0] : undefined
}

/** Where each recently active artist stands: the building of their latest publish. */
export function whereabouts(village: Village, now: number, idleAfterMs: number): Map<string, string> {
  const places = new Map<string, string>()
  for (const publish of village.publishes) {
    if (publish.taskType && now - publish.publishedAt <= idleAfterMs) {
      places.set(publish.author, publish.taskType)
    }
  }
  return places
}
