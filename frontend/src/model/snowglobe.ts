/** A project seen as a snowglobe. Plain data and rules: no drawing, no network. */
export interface SnowGlobe {
  project: string
  /** Only publishes made from this moment on are part of the snowglobe. */
  since: number
  publishes: Publish[]
}

/** A task type the project is set up with: it gets a building in the snowglobe. */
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
  /** Its folder in AYON: the shot or asset, whose thumbnail stands for the version when it has none of its own. */
  folderId: string
  author: string
  status: string
  publishedAt: number
  /** The computer the version was published from, when AYON knows it. */
  machine: string | null
  /** The application it was published from, as AYON names it (maya, traypublisher, batchdelivery...), when AYON knows it. */
  host?: string | null
  /** Whether the version is part of a review session. */
  inReview: boolean
  /** Whether AYON keeps a picture of its own for it, and whether anything was put up for review with it; unknown where AYON does not say. */
  hasThumbnail?: boolean
  hasReviewables?: boolean
  /** Whether its folder, a shot or an asset, has a picture; unknown where AYON does not say. */
  hasFolderPicture?: boolean
  /** The other task types whose work was loaded to make this version, as AYON's links tell. */
  inputs: string[]
}

/**
 * Add a publish, or refresh it if its status changed, or whether it is in review.
 * 'ignored' means there is nothing new to show: too old, or already known as is.
 */
export function recordPublish(snowGlobe: SnowGlobe, publish: Publish): 'new' | 'updated' | 'ignored' {
  if (publish.publishedAt < snowGlobe.since) return 'ignored'

  const index = snowGlobe.publishes.findIndex((known) => known.id === publish.id)
  if (index >= 0) {
    const known = snowGlobe.publishes[index]
    if (known.status === publish.status && known.inReview === publish.inReview) return 'ignored'
    snowGlobe.publishes[index] = publish
    return 'updated'
  }
  snowGlobe.publishes.push(publish)
  snowGlobe.publishes.sort((a, b) => a.publishedAt - b.publishedAt)
  return 'new'
}

/** Forget a publish, typically a deleted version. Returns it if it was known. */
export function removePublish(snowGlobe: SnowGlobe, id: string): Publish | undefined {
  const index = snowGlobe.publishes.findIndex((known) => known.id === id)
  return index >= 0 ? snowGlobe.publishes.splice(index, 1)[0] : undefined
}

/** Whether a publish was made in one of these folders or below it. No folder is the whole project. */
export function inFolder(publish: Publish, folders: string[]): boolean {
  return folders.length === 0 || folders.some((folder) => publish.folderPath === folder || publish.folderPath.startsWith(`${folder}/`))
}

/** The snow globe as seen from some folders: only what was published there. */
export function narrowTo(snowGlobe: SnowGlobe, folders: string[]): SnowGlobe {
  return { ...snowGlobe, publishes: snowGlobe.publishes.filter((publish) => inFolder(publish, folders)) }
}

/** How many publishes each department made in the last `windowMs`: what makes its chimney smoke. */
export function publishCounts(snowGlobe: SnowGlobe, now: number, windowMs: number): Map<string, number> {
  const counts = new Map<string, number>()
  for (const { taskType, publishedAt } of snowGlobe.publishes) {
    if (taskType && now - publishedAt <= windowMs) counts.set(taskType, (counts.get(taskType) ?? 0) + 1)
  }
  return counts
}

/** Where an artist stands whose latest version is in a review session: in front of the review screen. */
export const AT_REVIEW = '\0review'

/** Where each recently active artist stands: the building of their latest publish, or the review if it is in review. */
export function whereabouts(snowGlobe: SnowGlobe, now: number, idleAfterMs: number): Map<string, string> {
  const places = new Map<string, string>()
  for (const publish of snowGlobe.publishes) {
    if (publish.taskType && now - publish.publishedAt <= idleAfterMs) {
      places.set(publish.author, publish.inReview ? AT_REVIEW : publish.taskType)
    }
  }
  return places
}

/** AYON is asked for at most this many publishes of a day, the latest: beyond, the first ones of the day are not known. */
export const MOST_PUBLISHES = 1000

/** The pile by the Studio is a stepped pyramid: its bottom layer is this many versions wide, each layer above one less. */
export const PILE_SIDE = 4
/** A chimney smokes for what was published in the last hour. */
export const SMOKE_WINDOW_MS = 3_600_000

/** An artist who has not published for this long has left the snowglobe. */
export const IDLE_AFTER_MS = 4 * 3_600_000

/** What the pile holds: full, it is carted off as one cartload, and starts again. */
/** How many boxes the pile holds: a square of PILE_SIDE boxes a side, and a smaller one on it, up to one. */
export const PILE_MOST = (PILE_SIDE * (PILE_SIDE + 1) * (2 * PILE_SIDE + 1)) / 6

