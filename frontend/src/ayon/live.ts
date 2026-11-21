import type { Session } from './session'

const [RETRY_MS, MOST_RETRY_MS] = [3000, 60_000]
/** AYON sends a heartbeat every 5 s: a longer silence means the connection is dead. */
const SILENCE_MS = 15_000

export interface LiveEvent {
  topic: string
  /** The project the event happened in, if it happened in one. */
  project?: string
  summary: {
    /** The entity an `entity.*` event is about. */
    entityId?: string
    /** What an `activity.created` event is: a comment, a status change... */
    activity_type?: string
    /** The entities an activity refers to; its `origin` is the one it was made on. */
    references?: { entity_id: string; entity_type: string; reference_type: string }[]
  }
}

interface Handlers {
  /** Called on every (re)connection: the moment to catch up on what was missed. */
  onOpen: () => void
  onEvent: (event: LiveEvent) => void
}

/**
 * Listen to the live events whose topic is in `topics`: those of one project, or without one, of every project.
 * AYON only sends events of projects the user can access.
 * AYON matches topics as prefixes, and some are chatty: `activity.created` brings a few small
 * messages per publish (watchers, status notes) besides the comments. They cost no request.
 * Reconnects by itself; call the returned function to stop.
 */
export function listen(session: Session, project: string | undefined, topics: string[], handlers: Handlers): () => void {
  let socket: WebSocket
  let silence: ReturnType<typeof setTimeout>
  let stopped = false

  const disconnect = () => {
    clearTimeout(silence)
    socket.onclose = null
    socket.close()
  }

  // The random part keeps every open tab from coming back at the same instant; each failure in a row waits twice as long,
  // up to a minute: a server in trouble is left alone.
  let failures = 0
  const reconnect = () => {
    disconnect()
    const pause = Math.min(MOST_RETRY_MS, RETRY_MS * 2 ** failures++)
    setTimeout(connect, pause + Math.random() * pause)
  }

  const expectMessage = () => {
    clearTimeout(silence)
    silence = setTimeout(reconnect, SILENCE_MS)
  }

  const connect = () => {
    if (stopped) return
    socket = new WebSocket(`${window.location.origin.replace(/^http/, 'ws')}/ws`)
    socket.onclose = reconnect
    socket.onopen = () => {
      failures = 0
      socket.send(JSON.stringify({ topic: 'auth', token: session.accessToken, subscribe: topics, project }))
      expectMessage()
      handlers.onOpen()
    }
    socket.onmessage = (message) => {
      expectMessage()
      const event: LiveEvent = JSON.parse(message.data)
      // AYON also sends heartbeats and server notices, whatever the subscription.
      if (topics.includes(event.topic)) handlers.onEvent(event)
    }
  }

  connect()
  return () => {
    stopped = true
    disconnect()
  }
}
