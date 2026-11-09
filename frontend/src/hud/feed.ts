import './feed.css'

/** The latest news of the village, in a corner of the screen: each line fades away by itself. */
const feed = document.getElementById('feed')!
const MOST_LINES = 6

/** Tell a piece of news, with the time it is. A click on it does `onClick`, if given. */
export function announce(news: string, onClick?: () => void) {
  const line = document.createElement('p')
  const time = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  line.textContent = `${time}  ${news}`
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
