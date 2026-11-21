/** Who is looking at the village: handed over by the AYON page that embeds us. */
export interface Session {
  accessToken: string
  /** The addon as installed on this server: needed to read its settings. */
  addonName: string
  addonVersion: string
  /** The project whose tab this is: its village is shown. */
  projectName: string
}

/** AYON posts the session to the addon iframe once it has loaded. */
export function waitForSession(): Promise<Session> {
  return new Promise((resolve) => {
    let shown: string | undefined
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin || !event.data?.accessToken || !event.data.projectName) return
      const { accessToken, addonName, addonVersion, projectName } = event.data
      // AYON may keep the tab and tell it of another project: the page starts again, on that project's village.
      if (shown !== undefined && projectName !== shown) return window.location.reload()
      shown = projectName
      resolve({ accessToken, addonName, addonVersion, projectName })
    }
    window.addEventListener('message', onMessage)
  })
}
