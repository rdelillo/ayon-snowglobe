import './feed.css'
import { hourAt } from '../model/time'

/** The latest news of the snow globe, in a corner of the screen: a line fades away by itself, except the latest. */
const feed = document.getElementById('feed')!
// A screen reader reads each piece of news as it comes, without interrupting.
feed.setAttribute('role', 'log')
feed.setAttribute('aria-live', 'polite')
const MOST_LINES = 2

/**
 * Tell a piece of news, with the time it happened: now, unless told otherwise. A click on it does `onClick`, if given;
 * `onPoint` hears when it is pointed at and left, as a line of a ledger is.
 */
export function announce(news: string, onClick?: () => void, at = Date.now(), onPoint?: (isOn: boolean) => void) {
  const line = document.createElement('p')
  // The hour first, small and golden, then the news.
  line.append(Object.assign(document.createElement('time'), { textContent: hourAt(at) }), news)
  if (onClick) line.className = 'clickable'
  line.onclick = onClick ?? null
  if (onPoint) {
    line.onpointerenter = () => onPoint(true)
    line.onpointerleave = () => onPoint(false)
  }
  // The stylesheet slides a line in, and later fades it out; it is then taken away.
  line.onanimationend = (event) => event.animationName === 'feed-out' && line.remove()
  feed.prepend(line)
  while (feed.children.length > MOST_LINES) feed.lastElementChild!.remove()
}

/** Tell something the player must know, as a load that failed: shown even while the news is hidden. */
export function warn(news: string) {
  announce(news)
  feed.firstElementChild!.classList.add('alert')
}

export function clearFeed() {
  feed.replaceChildren()
}
