import './feed.css'
import { hourAt } from '../model/time'

/** The latest news of the village, in a corner of the screen: a line fades away by itself, except the latest. */
const feed = document.getElementById('feed')!
const MOST_LINES = 6

/** Tell a piece of news, with the time it is. A click on it does `onClick`, if given. */
export function announce(news: string, onClick?: () => void) {
  const line = document.createElement('p')
  line.textContent = `${hourAt(Date.now())}  ${news}`
  if (onClick) line.className = 'clickable'
  line.onclick = onClick ?? null
  // The stylesheet fades a line out; it is then taken away.
  line.onanimationend = () => line.remove()
  feed.prepend(line)
  while (feed.children.length > MOST_LINES) feed.lastElementChild!.remove()
}

export function clearFeed() {
  feed.replaceChildren()
}
