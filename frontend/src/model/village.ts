/** A project seen as a village. Plain data and rules: no drawing, no network. */
export interface Village {
  project: string
  /** Only publishes made from this moment on are part of the village. */
  since: number
  publishes: Publish[]
}

/** A task type the project is set up with: it gets a building in the village. */
export interface Department {
  taskType: string
  color: string
}

/** One published version: drawn as a box that travels from a building to the pile. */
export interface Publish {
  id: string
  /** What was published: the product and its version, like "renderMain v003". */
  name: string
  /** Null when the version was published outside any task. */
  taskType: string | null
  folderPath: string
  author: string
  status: string
  publishedAt: number
  /** The computer the version was published from, when AYON knows it. */
  machine: string | null
  /** Whether the version is part of a review session. */
  inReview: boolean
  /** The other task types whose work was loaded to make this version, as AYON's links tell. */
  inputs: string[]
}

/**
 * Add a publish, or refresh it if its status changed, or whether it is in review.
 * 'ignored' means there is nothing new to show: too old, or already known as is.
 */
export function recordPublish(village: Village, publish: Publish): 'new' | 'updated' | 'ignored' {
  if (publish.publishedAt < village.since) return 'ignored'

  const index = village.publishes.findIndex((known) => known.id === publish.id)
  if (index >= 0) {
    const known = village.publishes[index]
    if (known.status === publish.status && known.inReview === publish.inReview) return 'ignored'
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

/** Whether a publish was made in a folder or below it. The empty path is the whole project. */
export function inFolder(publish: Publish, folder: string): boolean {
  return folder === '' || publish.folderPath === folder || publish.folderPath.startsWith(`${folder}/`)
}

/** The village as seen from one folder: only what was published there. */
export function narrowTo(village: Village, folder: string): Village {
  return { ...village, publishes: village.publishes.filter((publish) => inFolder(publish, folder)) }
}

/**
 * The folders that received a publish, and the folders above them, down to `maxDepth` levels:
 * what the view can be narrowed to.
 */
export function activeFolders(village: Village, maxDepth: number): string[] {
  const paths = new Set<string>()
  for (const { folderPath } of village.publishes) {
    const names = folderPath.split('/').slice(1, maxDepth + 1)
    names.forEach((_, depth) => paths.add(`/${names.slice(0, depth + 1).join('/')}`))
  }
  return [...paths].sort()
}

/** How many publishes each department made in the last `windowMs`: what makes its chimney smoke. */
export function publishCounts(village: Village, now: number, windowMs: number): Map<string, number> {
  const counts = new Map<string, number>()
  for (const { taskType, publishedAt } of village.publishes) {
    if (taskType && now - publishedAt <= windowMs) counts.set(taskType, (counts.get(taskType) ?? 0) + 1)
  }
  return counts
}

/** Where an artist stands whose latest version is in a review session: in front of the review screen. */
export const AT_REVIEW = '\0review'

/** Where each recently active artist stands: the building of their latest publish, or the review if it is in review. */
export function whereabouts(village: Village, now: number, idleAfterMs: number): Map<string, string> {
  const places = new Map<string, string>()
  for (const publish of village.publishes) {
    if (publish.taskType && now - publish.publishedAt <= idleAfterMs) {
      places.set(publish.author, publish.inReview ? AT_REVIEW : publish.taskType)
    }
  }
  return places
}

/** How many publishes each department made today. */
export function countByDepartment(village: Village): Map<string, number> {
  const counts = new Map<string, number>()
  for (const { taskType } of village.publishes) {
    if (taskType) counts.set(taskType, (counts.get(taskType) ?? 0) + 1)
  }
  return counts
}

/** AYON is asked for at most this many publishes of a day, the latest: beyond, the first ones of the day are not known. */
export const MOST_PUBLISHES = 1000

/** The pile by the church is a stepped pyramid: its bottom layer is this many versions wide, each layer above one less. */
export const PILE_SIDE = 5
/** A chimney smokes for what was published in the last hour, over the valley as in a village. */
export const SMOKE_WINDOW_MS = 3_600_000

/** An artist who has not published for this long has left the village. */
export const IDLE_AFTER_MS = 4 * 3_600_000

/** What the pile holds: full, it is carted off as one cartload, and starts again. */
export const CARTLOAD = (PILE_SIDE * (PILE_SIDE + 1) * (2 * PILE_SIDE + 1)) / 6

/** A number of versions as cartloads: how many are full, how many versions lie loose in the pile, how many more fill it. */
export function cartloads(count: number): { full: number; loose: number; toNext: number } {
  const loose = count % CARTLOAD
  return { full: Math.floor(count / CARTLOAD), loose, toNext: CARTLOAD - loose }
}
