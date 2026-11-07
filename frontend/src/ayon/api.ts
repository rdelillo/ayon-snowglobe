import type { Rules } from '../model/rules'
import type { Building, Publish } from '../model/village'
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
}

/** Active projects only. 1000 is far above any studio's count; AYON's default page is 100. */
export async function fetchActiveProjects(session: Session): Promise<Project[]> {
  const data = await query<{ projects: { edges: { node: Project }[] } }>(
    session,
    '{ projects(first: 1000, visibility: VISIBLE) { edges { node { name code } } } }',
  )
  return data.projects.edges.map((edge) => edge.node)
}

/** One building per task type in use, from a single aggregate query. */
export async function fetchBuildings(session: Session, project: string): Promise<Building[]> {
  type Groups = { groups: { value: string; color: string }[] }
  const { groups } = await request<Groups>(session, `/api/projects/${project}/grouping/task/taskType`)
  return groups.map((group) => ({ taskType: group.value, color: group.color }))
}

/** The addon's settings for the project, and the statuses the project marks as blocked. */
export async function fetchRules(session: Session, project: string): Promise<Rules> {
  type Settings = { ingest_task_types: string[]; delivered_statuses: string[]; farm_machines: string }
  type Statuses = { project: { statuses: { name: string; state: string }[] } }
  const [settings, { project: { statuses } }] = await Promise.all([
    request<Settings>(session, `/api/addons/${session.addonName}/${session.addonVersion}/settings/${project}`),
    query<Statuses>(session, 'query ($project: String!) { project(name: $project) { statuses { name state } } }', { project }),
  ])
  return {
    ingestTaskTypes: settings.ingest_task_types,
    deliveredStatuses: settings.delivered_statuses,
    farmMachines: settings.farm_machines,
    blockedStatuses: statuses.filter((status) => status.state === 'blocked').map((status) => status.name),
  }
}

export function fetchPublishesSince(session: Session, project: string, since: number): Promise<Publish[]> {
  const condition = { key: 'createdAt', operator: 'gt', value: new Date(since).toISOString() }
  return fetchPublishes(session, project, { filter: JSON.stringify({ conditions: [condition] }) })
}

export function fetchPublishesById(session: Session, project: string, ids: string[]): Promise<Publish[]> {
  return fetchPublishes(session, project, { ids })
}

interface VersionNode {
  id: string
  version: number
  author: string
  status: string
  createdAt: string
  attrib: { machine?: string }
  entityLists: { entityListType: string }[]
  task: { taskType: string } | null
  product: { name: string; folder: { path: string } }
}

/** At most the 1000 latest matching versions: a bound on what one tab can ask of the server. */
async function fetchPublishes(session: Session, project: string, selection: object): Promise<Publish[]> {
  const data = await query<{ project: { versions: { edges: { node: VersionNode }[] } } }>(
    session,
    `query ($project: String!, $ids: [String!], $filter: String) {
      project(name: $project) {
        versions(ids: $ids, filter: $filter, last: 1000, sortBy: "createdAt") {
          edges { node {
            id version author status createdAt attrib
            entityLists { entityListType }
            task { taskType }
            product { name folder { path } }
          } }
        }
      }
    }`,
    { project, ...selection },
  )
  // Hero versions (negative numbers) are copies of a version already counted.
  const versions = data.project.versions.edges.map((edge) => edge.node).filter((node) => node.version > 0)
  return versions.map((node) => ({
    id: node.id,
    taskType: node.task?.taskType ?? null,
    product: node.product.name,
    folderPath: node.product.folder.path,
    version: node.version,
    author: node.author,
    status: node.status,
    publishedAt: Date.parse(node.createdAt),
    machine: node.attrib.machine ?? null,
    inReview: node.entityLists.some((list) => list.entityListType === 'review-session'),
  }))
}
