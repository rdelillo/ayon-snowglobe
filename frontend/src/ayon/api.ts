import type { Session } from './session'

/** Run a GraphQL query as the connected user; AYON only returns what they may see. */
export async function query<T>(session: Session, graphql: string): Promise<T> {
  const response = await fetch('/graphql', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${session.accessToken}`,
    },
    body: JSON.stringify({ query: graphql }),
  })
  if (!response.ok) throw new Error(`AYON answered ${response.status}`)
  const { data, errors } = await response.json()
  if (errors?.length) throw new Error(errors[0].message)
  return data as T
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
