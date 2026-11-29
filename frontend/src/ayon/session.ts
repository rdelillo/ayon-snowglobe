/** Who is looking at the snow globe: handed over by the AYON page that embeds us. */
export interface Session {
  accessToken: string
  /** The addon as installed on this server: needed to read its settings. */
  addonName: string
  addonVersion: string
  /** The project whose tab this is: its snow globe is shown. */
  projectName: string
  /**
   * Set when the page is not in AYON but served by viewer.py, which passes its reading on to a remote AYON server with
   * its own key: that server's address. The page then only reads, and asks the server every so often for news.
   */
  remote?: string
}

/** Whether the page is served by viewer.py rather than shown in AYON. */
export let isViewer = false

/** Served by viewer.py, the page is told its project and server by it, at once. */
async function viewerSession(): Promise<Session | undefined> {
  const answer = await fetch('./viewer.json').catch(() => undefined)
  if (!answer?.ok || !answer.headers.get('Content-Type')?.includes('json')) return undefined
  const { projectName, server } = await answer.json()
  isViewer = !!projectName
  return projectName ? { accessToken: 'viewer', addonName: 'snowglobe', addonVersion: 'viewer', projectName, remote: server } : undefined
}

/** The folders picked in AYON's own folder tree, beside the tab, as AYON last told them: their ids. */
let focused: string[] = []
const listeners = new Set<(ids: string[]) => void>()

/**
 * AYON posts the session to the addon iframe once it has loaded, then again each time the folders picked
 * in its tree change. Told of another project, the page starts again on that project's snowglobe.
 */
export function waitForSession(): Promise<Session> {
  return new Promise((resolve) => {
    void viewerSession().then((session) => session && resolve(session))
    let shown: string | undefined
    addEventListener('message', (event: MessageEvent) => {
      if (event.origin !== window.location.origin || !event.data?.accessToken || !event.data.projectName) return
      const { accessToken, addonName, addonVersion, projectName, context } = event.data
      if (shown !== undefined && projectName !== shown) return window.location.reload()
      shown = projectName
      resolve({ accessToken, addonName, addonVersion, projectName })
      const ids: string[] = context?.focused?.folders ?? []
      if (ids.join() === focused.join()) return
      focused = ids
      for (const listener of listeners) listener(focused)
    })
  })
}

/** Follow the folders picked in AYON's tree: told them at once, then at each change, until the returned function is called. */
export function followFolders(listener: (ids: string[]) => void): () => void {
  listeners.add(listener)
  listener(focused)
  return () => listeners.delete(listener)
}
