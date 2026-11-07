/** Who is looking at the village: handed over by the AYON page that embeds us. */
export interface Session {
  accessToken: string
}

/** AYON posts the session to the addon iframe once it has loaded. */
export function waitForSession(): Promise<Session> {
  return new Promise((resolve) => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin || !event.data?.accessToken) return
      window.removeEventListener('message', onMessage)
      resolve({ accessToken: event.data.accessToken })
    }
    window.addEventListener('message', onMessage)
  })
}
