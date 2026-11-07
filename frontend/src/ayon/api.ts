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

/** One building per task type in use, with its share of tasks in progress. */
export async function fetchBuildings(session: Session, project: string): Promise<Building[]> {
  type Groups = { groups: { value: string; color: string; count: number }[] }
  const [{ groups }, busy] = await Promise.all([
    request<Groups>(session, `/api/projects/${project}/grouping/task/taskType`),
    fetchBusyTasks(session, project),
  ])
  return groups.map((group) => ({
    taskType: group.value,
    color: group.color,
    workload: Math.min(1, (busy.get(group.value) ?? 0) / group.count),
  }))
}

/** How many tasks are in progress, per task type. Counts at most 2000 tasks, to bound the query. */
async function fetchBusyTasks(session: Session, project: string): Promise<Map<string, number>> {
  type Statuses = { project: { statuses: { name: string; state: string }[] } }
  const { statuses } = (await query<Statuses>(session, 'query ($project: String!) { project(name: $project) { statuses { name state } } }', { project })).project
  const inProgress = statuses.filter((status) => status.state === 'in_progress').map((status) => status.name)

  type Tasks = { project: { tasks: { edges: { node: { taskType: string } }[] } } }
  const data = await query<Tasks>(
    session,
    `query ($project: String!, $statuses: [String!]) {
      project(name: $project) { tasks(statuses: $statuses, first: 2000) { edges { node { taskType } } } }
    }`,
    { project, statuses: inProgress },
  )
  const busy = new Map<string, number>()
  for (const { node } of data.project.tasks.edges) busy.set(node.taskType, (busy.get(node.taskType) ?? 0) + 1)
  return busy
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
            id version author status createdAt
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
  }))
}
