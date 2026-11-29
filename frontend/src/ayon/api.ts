import type { Rules } from '../model/rules'
import type { Workfile } from '../model/sessions'
import type { Department, Publish } from '../model/snowglobe'
import { MOST_PUBLISHES } from '../model/snowglobe'
import type { Session } from './session'

/** Call AYON as the connected user; AYON only returns what they may see. */
async function request<T>(session: Session, path: string, body?: object): Promise<T> {
  const response = await fetch(path, {
    method: body ? 'POST' : 'GET',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${session.accessToken}`,
    },
    body: body && JSON.stringify(body),
  })
  if (!response.ok) throw new Error(`AYON answered ${response.status}`)
  return response.json()
}

async function query<T>(session: Session, graphql: string, variables = {}): Promise<T> {
  type Answer = { data: T; errors?: { message: string }[] }
  const { data, errors } = await request<Answer>(session, '/graphql', { query: graphql, variables })
  if (errors?.length) throw new Error(errors[0].message)
  return data
}

export interface Project {
  name: string
  code: string
  /** When the project was made, as a moment. */
  createdAt: number
  departments: Department[]
  /** The colour the project gives each status, by its name. */
  statusColors: Map<string, string>
}

/** The colour of a task type that was given none. */
const NO_COLOR = '#8a8a8a'

/** The project of the tab, with the task types it is set up with: its workshops. It reads no task. */
export async function fetchProject(session: Session, name: string): Promise<Project> {
  type Node = { name: string; code: string; createdAt: string; taskTypes: { name: string; color: string | null }[]; statuses: { name: string; color: string | null }[] }
  const data = await query<{ project: Node | null }>(session, 'query ($name: String!) { project(name: $name) { name code createdAt taskTypes { name color } statuses { name color } } }', { name })
  if (!data.project) throw new Error(`no project ${name}`)
  const { taskTypes, statuses } = data.project
  return {
    name: data.project.name,
    code: data.project.code,
    createdAt: Date.parse(data.project.createdAt),
    departments: taskTypes.map((taskType) => ({ taskType: taskType.name, color: taskType.color ?? NO_COLOR })),
    statusColors: new Map((statuses ?? []).map((status) => [status.name, status.color ?? NO_COLOR])),
  }
}

/** The AYON server the project lives on: its version, and how long it has been up, in seconds. */
export interface Instance {
  version: string
  uptime: number
}

/** What the server says of itself; asked once per page. Who is connected is not read. */
export async function fetchInstance(session: Session): Promise<Instance> {
  const info = await request<{ version?: string; releaseInfo?: { version?: string }; uptime?: number }>(session, '/api/info')
  return { version: info.releaseInfo?.version ?? info.version ?? '?', uptime: info.uptime ?? 0 }
}

/** What a version is, beyond what the snow globe already knows of it: its product, its files, how it was rendered. */
export interface VersionDetails {
  product: string
  productType: string
  /** The names of its files, as AYON keeps them: exr, mov, abc… */
  representations: string[]
  frames?: string
  resolution?: string
  fps?: number
  comment?: string
}

/** What AYON knows of one version: asked when it is picked in a ledger. */
export async function fetchVersionDetails(session: Session, project: string, id: string): Promise<VersionDetails | null> {
  type Node = {
    product: { name: string; productType: string } | null
    representations: { edges: { node: { name: string } }[] }
    attrib: { frameStart: number | null; frameEnd: number | null; fps: number | null; resolutionWidth: number | null; resolutionHeight: number | null; comment: string | null }
  }
  const data = await query<{ project: { version: Node | null } }>(
    session,
    `query ($project: String!, $id: String!) { project(name: $project) { version(id: $id) {
      product { name productType } representations { edges { node { name } } }
      attrib { frameStart frameEnd fps resolutionWidth resolutionHeight comment }
    } } }`,
    { project, id },
  )
  const version = data.project.version
  if (!version) return null
  const { frameStart, frameEnd, fps, resolutionWidth, resolutionHeight, comment } = version.attrib
  return {
    product: version.product?.name ?? '',
    productType: version.product?.productType ?? '',
    representations: version.representations.edges.map(({ node }) => node.name),
    frames: frameStart !== null && frameEnd !== null ? `${frameStart}–${frameEnd}` : undefined,
    resolution: resolutionWidth && resolutionHeight ? `${resolutionWidth}×${resolutionHeight}` : undefined,
    fps: fps ?? undefined,
    comment: comment || undefined,
  }
}

/** Hero versions (version 0 and below) are copies of a version already counted: never read nor counted. */
const NOT_HERO = { key: 'version', operator: 'gt', value: 0 }

/**
 * How many versions each task type published up to a moment, in one request: created before it (`lt`), or at it too (`lte`).
 * AYON counts them without sending any (`first: 0`), one count per task type.
 */
export async function fetchCountsUpTo(session: Session, project: string, taskTypes: string[], operator: 'lt' | 'lte', time: number, folderIds: string[] = []): Promise<Map<string, number>> {
  if (!taskTypes.length) return new Map()
  const filter = JSON.stringify({ conditions: [NOT_HERO, { key: 'createdAt', operator, value: new Date(time).toISOString() }] })
  // Narrowed to some folders, what was published in them and in all the folders under them.
  const within = folderIds.length ? `, folderIds: ${JSON.stringify(folderIds)}, includeFolderChildren: true` : ''
  const counts = taskTypes.map((_, nth) => `t${nth}: versions(first: 0, filter: $filter, taskFilter: $task${nth}${within}, calculateSpecificStatistics: [{ field: "id", aggregations: [COUNT] }]) { fieldStats { count } }`)
  const variables = Object.fromEntries(taskTypes.map((taskType, nth) => [`task${nth}`, JSON.stringify({ conditions: [{ key: 'taskType', operator: 'eq', value: taskType }] })]))
  const data = await query<{ project: Record<string, { fieldStats: { count: number | null }[] }> }>(
    session,
    `query ($project: String!, $filter: String, ${taskTypes.map((_, nth) => `$task${nth}: String`).join(', ')}) { project(name: $project) { ${counts.join(' ')} } }`,
    { project, filter, ...variables },
  )
  return new Map(taskTypes.map((taskType, nth) => [taskType, data.project[`t${nth}`].fieldStats[0]?.count ?? 0]))
}

/**
 * When each task type published its first versions, oldest first, at most `most` of them: when its workshop opened
 * and when it grew. One request, of dates only.
 */
export async function fetchFirstVersions(session: Session, project: string, taskTypes: string[], most: number): Promise<Map<string, number[]>> {
  if (!taskTypes.length) return new Map()
  const firsts = taskTypes.map((_, nth) => `t${nth}: versions(first: ${most}, sortBy: "createdAt", filter: $filter, taskFilter: $task${nth}) { edges { node { createdAt } } }`)
  const variables = Object.fromEntries(taskTypes.map((taskType, nth) => [`task${nth}`, JSON.stringify({ conditions: [{ key: 'taskType', operator: 'eq', value: taskType }] })]))
  const data = await query<{ project: Record<string, { edges: { node: { createdAt: string } }[] }> }>(
    session,
    `query ($project: String!, $filter: String, ${taskTypes.map((_, nth) => `$task${nth}: String`).join(', ')}) { project(name: $project) { ${firsts.join(' ')} } }`,
    { project, filter: JSON.stringify({ conditions: [NOT_HERO] }), ...variables },
  )
  return new Map(taskTypes.map((taskType, nth) => [taskType, data.project[`t${nth}`].edges.map(({ node }) => Date.parse(node.createdAt))]))
}

/** The paths of folders, from their ids: '/sq01/sh010'. */
export async function fetchFolderPaths(session: Session, project: string, ids: string[]): Promise<string[]> {
  if (!ids.length) return []
  const data = await query<{ project: { folders: { edges: { node: { path: string } }[] } } }>(
    session,
    'query ($project: String!, $ids: [String!]) { project(name: $project) { folders(ids: $ids) { edges { node { path } } } } }',
    { project, ids },
  )
  return data.project.folders.edges.map(({ node }) => node.path)
}

/** The addon's settings as it is installed, without changes: those of server/settings.py. */
const DEFAULT_SETTINGS = { ingest_task_types: ['Edit'], delivered_statuses: ['Delivered'], sent_back_statuses: ['Retake', 'Changes requested', 'Rejected'], farm_machines: '' }

/** The addon's settings for the project. */
export async function fetchRules(session: Session, project: string): Promise<Rules> {
  type Settings = {
    ingest_task_types: string[]
    delivered_statuses: string[]
    sent_back_statuses: string[]
    farm_machines: string
  }
  const { addonName, addonVersion } = session
  // A remote server may not have the addon: its usual settings, then.
  const settings = session.remote ? DEFAULT_SETTINGS : await request<Settings>(session, `/api/addons/${addonName}/${addonVersion}/settings/${project}`)
  return {
    ingestTaskTypes: settings.ingest_task_types,
    deliveredStatuses: settings.delivered_statuses,
    sentBackStatuses: settings.sent_back_statuses,
    farmMachines: settings.farm_machines,
  }
}

export function fetchPublishesSince(session: Session, project: string, since: number): Promise<Publish[]> {
  const condition = { key: 'createdAt', operator: 'gt', value: new Date(since).toISOString() }
  return fetchPublishes(session, project, { conditions: [condition] })
}

export function fetchPublishesById(session: Session, project: string, ids: string[]): Promise<Publish[]> {
  return fetchPublishes(session, project, { conditions: [] }, ids)
}

/** The most versions read to learn the chain of the workshops, whatever their day. */
const MOST_FOR_CHAIN = 300

/** The chain of the workshops as the latest versions tell it, whatever their day: each task type, and those whose work it used. */
export async function fetchChain(session: Session, project: string): Promise<Map<string, Set<string>>> {
  const chain = new Map<string, Set<string>>()
  for (const { taskType, inputs } of await fetchPublishes(session, project, { conditions: [] }, undefined, MOST_FOR_CHAIN)) {
    if (taskType && inputs.length) inputs.forEach((input) => chain.set(taskType, (chain.get(taskType) ?? new Set()).add(input)))
  }
  return chain
}

/** The most workfiles read in one request: the latest saved, enough for every session of a busy half hour. */
const MOST_WORKFILES = 200

/** The workfiles of a project saved last, at most `MOST_WORKFILES`: AYON cannot be asked for those of a time only. */
export async function fetchWorkfiles(session: Session, project: string): Promise<Workfile[]> {
  type Node = { path: string; updatedAt: string; updatedBy: string | null; createdBy: string | null; data: string | { host_name?: unknown } | null; task: { taskType: string; folder: { path: string } | null } | null }
  const data = await query<{ project: { workfiles: { edges: { node: Node }[] } } }>(
    session,
    `query ($project: String!) {
      project(name: $project) {
        workfiles(last: ${MOST_WORKFILES}, sortBy: "updatedAt") {
          edges { node { path updatedAt updatedBy createdBy data task { taskType folder { path } } } }
        }
      }
    }`,
    { project },
  )
  // AYON gives a workfile's data as JSON text.
  const hostOf = (data: Node['data']) => {
    try {
      const host = (typeof data === 'string' ? JSON.parse(data || '{}') : (data ?? {})).host_name
      return typeof host === 'string' ? host : null
    } catch {
      // Data AYON could not read back: the name of the file still tells the application.
      return null
    }
  }
  return data.project.workfiles.edges.map(({ node }) => ({
    taskType: node.task?.taskType ?? null,
    folderPath: node.task?.folder?.path ?? '',
    path: node.path,
    author: node.updatedBy ?? node.createdBy ?? 'someone',
    savedAt: Date.parse(node.updatedAt),
    host: hostOf(node.data),
  }))
}

/** A version's thumbnail, if it has one: one small image, asked once per version shown on the review screen. */
/** An image AYON keeps, at a path of the project, or none. */
async function imageAt(session: Session, project: string, path: string): Promise<ImageBitmap | null> {
  const response = await fetch(`/api/projects/${project}/${path}`, { headers: { Authorization: `Bearer ${session.accessToken}` } })
  if (!response.ok || !response.headers.get('content-type')?.startsWith('image/')) return null
  return createImageBitmap(await response.blob())
}

/**
 * A version's own thumbnail; else the picture of what was put up for review, its first reviewable; else none. What AYON
 * already said the version does not have is not asked for: most versions then cost no request, and no refusal.
 */
export async function fetchThumbnail(session: Session, project: string, { id, hasThumbnail, hasReviewables }: Pick<Publish, 'id' | 'hasThumbnail' | 'hasReviewables'>): Promise<ImageBitmap | null> {
  const own = hasThumbnail === false ? null : await imageAt(session, project, `versions/${id}/thumbnail?placeholder=none`)
  if (own || hasReviewables === false) return own
  const reviewables = await fetch(`/api/projects/${project}/versions/${id}/reviewables`, { headers: { Authorization: `Bearer ${session.accessToken}` } })
    .then((response) => (response.ok ? response.json() : { reviewables: [] }))
    .then((answer: { reviewables?: { fileId: string }[] }) => answer.reviewables ?? [])
  return reviewables[0] ? imageAt(session, project, `files/${reviewables[0].fileId}/thumbnail`) : null
}

/** A folder's thumbnail, a shot's or an asset's: what stands for its versions that have none. */
export const fetchFolderThumbnail = (session: Session, project: string, folderId: string) => imageAt(session, project, `folders/${folderId}/thumbnail?placeholder=none`)

/** The address of a version's page in AYON: the project overview, with the version's panel open. */
export function versionPage(project: string, versionId: string): string {
  return `/projects/${project}/overview?${new URLSearchParams({ project, type: 'version', id: versionId })}`
}

/** Comment on a version as the connected user. AYON refuses if they may not. */
export async function postComment(session: Session, project: string, versionId: string, text: string) {
  await request(session, `/api/projects/${project}/version/${versionId}/activities`, { activityType: 'comment', body: text })
}

interface VersionNode {
  id: string
  /** Like "v003". */
  name: string
  version: number
  author: string
  status: string
  createdAt: string
  attrib: { machine?: string }
  /** The review sessions, still open, that the version is part of. */
  reviewSessions: { id: string }[]
  task: { taskType: string } | null
  product: { name: string; folder: { id: string; path: string; thumbnailId?: string | null } }
  /** Whether it has a picture of its own, and reviewables: only where the server can tell (see `PICTURES_TOLD`). */
  thumbnailId?: string | null
  hasReviewables?: boolean
}

/** What says, with each version, whether it has pictures at all. An older server that cannot tell is no longer asked. */
const PICTURES_TOLD = 'thumbnailId hasReviewables'
let arePicturesTold = true

/**
 * At most the 1000 latest matching versions: a bound on what one tab can ask of the server.
 * A project that publishes more than that in a day shows its 1000 latest versions only.
 */
async function fetchPublishes(session: Session, project: string, filter: { conditions: object[] }, ids?: string[], most = MOST_PUBLISHES): Promise<Publish[]> {
  type Answer = { project: { versions: { edges: { node: VersionNode }[] } } }
  const ask = (pictures: string) =>
    query<Answer>(
      session,
      `query ($project: String!, $ids: [String!], $filter: String) {
      project(name: $project) {
        versions(ids: $ids, filter: $filter, last: ${most}, sortBy: "createdAt") {
          edges { node {
            id name version author status createdAt attrib ${pictures}
            reviewSessions: entityLists(entityListTypes: ["review-session"], visibility: VISIBLE) { id }
            task { taskType }
            product { name folder { id path ${pictures && 'thumbnailId'} } }
          } }
        }
      }
    }`,
      // Heroes are left out by AYON itself: 1000 versions told are 1000 versions, and the count of a cut day is right.
      { project, ids, filter: JSON.stringify({ conditions: [NOT_HERO, ...filter.conditions] }) },
    )
  const data = await (arePicturesTold ? ask(PICTURES_TOLD) : ask('')).catch((error: Error) => {
    // A server that does not know these words: asked without them, from now on.
    if (!arePicturesTold || !/thumbnailId|hasReviewables/.test(error.message)) throw error
    arePicturesTold = false
    return ask('')
  })
  const versions = data.project.versions.edges.map((edge) => edge.node)
  // What a version was made from is a bonus: without it, versions still travel.
  const inputs = await fetchInputs(session, project, versions).catch(() => new Map<string, string[]>())
  return versions.map((node) => ({
    id: node.id,
    name: `${node.product.name} ${node.name}`,
    taskType: node.task?.taskType ?? null,
    folderPath: node.product.folder.path,
    folderId: node.product.folder.id,
    author: node.author,
    status: node.status,
    publishedAt: Date.parse(node.createdAt),
    machine: node.attrib.machine ?? null,
    inReview: node.reviewSessions.length > 0,
    hasThumbnail: node.thumbnailId === undefined ? undefined : !!node.thumbnailId,
    hasReviewables: node.hasReviewables,
    hasFolderPicture: node.product.folder.thumbnailId === undefined ? undefined : !!node.product.folder.thumbnailId,
    inputs: inputs.get(node.id) ?? [],
  }))
}

/** The most links read in one request. */
const MOST_LINKS = 1000

/** A link from a version (`inputId`, published for a task of `taskType`) to a version made from it. */
interface Link {
  outputId: string
  inputId: string
  taskType: string | undefined
}

/** The links that lead to the given versions: one request, which reads no more than the links themselves. */
async function fetchLinks(session: Session, project: string, versionIds: string[]): Promise<Link[]> {
  type Edge = { outputId: string; inputId: string; inputNode: { task: { taskType: string } | null } | null }
  const data = await query<{ project: { links: { edges: Edge[] } } }>(
    session,
    `query ($project: String!, $ids: [String!]) {
      project(name: $project) {
        links(outputIds: $ids, inputTypes: ["version"], outputTypes: ["version"], first: ${MOST_LINKS}) {
          edges { outputId inputId inputNode { ... on VersionNode { task { taskType } } } }
        }
      }
    }`,
    { project, ids: versionIds },
  )
  return data.project.links.edges.map((edge) => ({ outputId: edge.outputId, inputId: edge.inputId, taskType: edge.inputNode?.task?.taskType }))
}

/**
 * The other task types whose work each version was made from: one request, or two.
 * A version is linked to what its workfile loaded through that workfile, a version of its own task:
 * only such links are followed a second time.
 */
async function fetchInputs(session: Session, project: string, versions: VersionNode[]): Promise<Map<string, string[]>> {
  const inputs = new Map<string, Set<string>>()
  if (!versions.length) return new Map()
  const ownTaskType = new Map(versions.map((version) => [version.id, version.task?.taskType]))
  const note = (versionId: string, taskType: string | undefined) => {
    if (taskType && taskType !== ownTaskType.get(versionId)) inputs.set(versionId, (inputs.get(versionId) ?? new Set()).add(taskType))
  }

  const direct = await fetchLinks(session, project, [...ownTaskType.keys()])
  for (const link of direct) note(link.outputId, link.taskType)
  const own = direct.filter((link) => link.taskType && link.taskType === ownTaskType.get(link.outputId))
  if (own.length) {
    const beyond = await fetchLinks(session, project, [...new Set(own.map((link) => link.inputId))])
    for (const link of own) {
      for (const further of beyond) if (further.outputId === link.inputId) note(link.outputId, further.taskType)
    }
  }
  return new Map([...inputs].map(([versionId, taskTypes]) => [versionId, [...taskTypes]]))
}

/** What AYON's server has of the studio, and of itself, to show in the snow globe: any of it may be missing. */
export interface Branding {
  /** The studio's name, as set in the server's settings: only told to those who may read them. */
  studio?: string
  /** The studio's logo and the picture of the login page, as set in the server's customization. */
  logo: ImageBitmap | null
  backdrop: ImageBitmap | null
  /** AYON's own logo, as the server serves it to its own pages. */
  ayon: HTMLImageElement | null
  /** Where the icon of an application is served, by the applications addon: none without that addon. */
  iconOf: (host: string) => string | undefined
}

/** An image the server serves to anyone, or none: never an error. */
async function served(path: string): Promise<ImageBitmap | null> {
  try {
    const response = await fetch(path)
    if (!response.ok || !response.headers.get('Content-Type')?.startsWith('image/')) return null
    return await createImageBitmap(await response.blob())
  } catch {
    return null
  }
}

/** AYON's logo is a drawing: loaded as the page would, and only if the server has it. */
function ayonLogo(): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const image = new Image()
    image.onload = () => resolve(image.naturalWidth ? image : null)
    image.onerror = () => resolve(null)
    image.src = '/AYON.svg'
  })
}

/** A picture of the studio found missing is not asked for again for this long: a studio seldom gets a logo. */
const MISSING_FOR_MS = 24 * 3600_000

/**
 * Whether a picture of the studio is worth asking the server for: yes if its settings name one, no if they say there
 * is none. Settings that were not told (`undefined`: only administrators read them) leave it to be tried, unless it
 * was found missing lately, at `missedAt`.
 */
export function isWorthAsking(told: string | null | undefined, missedAt: number | undefined, now: number): boolean {
  if (told !== undefined) return !!told
  return missedAt === undefined || !(now - missedAt < MISSING_FOR_MS)
}

/** A picture of the studio as the server's customization keeps it, by its name there, or none: asked only if worth it, and a miss is remembered by the browser. */
async function studioPicture(name: string, told: string | null | undefined): Promise<ImageBitmap | null> {
  const key = `snowglobe-no-${name}`
  const kept = (() => {
    try {
      return Number(localStorage.getItem(key)) || undefined
    } catch {
      return undefined
    }
  })()
  if (!isWorthAsking(told, kept, Date.now())) return null
  const picture = await served(`/api/config/files/${name}`)
  try {
    if (picture) localStorage.removeItem(key)
    else localStorage.setItem(key, String(Date.now()))
  } catch {
    // A browser that keeps nothing asks again at the next visit.
  }
  return picture
}

/**
 * The studio's name, logo and login picture, AYON's logo, and where the applications' icons are: all from the AYON
 * server itself, nothing from elsewhere. Whatever is missing, or refused (a remote viewer, a user who is no
 * administrator), is simply not there. The studio's pictures are asked for only if the server's settings name them:
 * a server without them is asked nothing, and answers no error.
 */
export async function fetchBranding(session: Session): Promise<Branding> {
  type Addons = { addons: { name: string; productionVersion?: string | null; versions: Record<string, unknown> }[] }
  type Config = { studio_name?: string; customization?: { studio_logo?: string | null; login_background?: string | null } }
  const pictures = request<Config>(session, '/api/config')
    .catch(() => undefined)
    .then(async (config) => {
      const told = (name: 'studio_logo' | 'login_background') => (config ? (config.customization?.[name] ?? null) : undefined)
      const [logo, backdrop] = await Promise.all([studioPicture('studio_logo', told('studio_logo')), studioPicture('login_background', told('login_background'))])
      return { config, logo, backdrop }
    })
  const [{ config, logo, backdrop }, ayon, addons] = await Promise.all([pictures, ayonLogo(), request<Addons>(session, '/api/addons').catch(() => undefined)])
  const applications = addons?.addons.find(({ name }) => name === 'applications')
  const version = applications && (applications.productionVersion || Object.keys(applications.versions).at(-1))
  return {
    studio: config?.studio_name || undefined,
    logo,
    backdrop,
    ayon,
    iconOf: (host) => (version && /^[a-z0-9_]+$/.test(host) ? `/addons/applications/${version}/public/icons/${host}.png` : undefined),
  }
}
