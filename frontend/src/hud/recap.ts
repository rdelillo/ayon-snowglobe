import './recap.css'

/** How long the card of the day stays, unless it is clicked away. */
const RECAP_MS = 9000

const card = document.createElement('section')
card.id = 'recap'
card.hidden = true
document.getElementById('hud')!.after(card)
let hiding = 0

/**
 * The card of the day, as a game shows at the end of a period: a title, and a few lines of what happened,
 * each a count and what it counts, and what a click on it opens, if anything. It goes by itself, or at a click.
 */
export function showRecap(title: string, lines: [count: number | string, what: string, onClick?: () => void][]) {
  const heading = document.createElement('h2')
  heading.textContent = title
  const rows = lines.map(([count, what, onClick]) => {
    const row = document.createElement('p')
    if (onClick) {
      row.className = 'clickable'
      row.onclick = onClick
    }
    const number = document.createElement('b')
    number.textContent = String(count)
    row.append(number, ` ${what}`)
    return row
  })
  // Its numbers can be saved as a small text file, for a team's morning or evening round.
  const save = document.createElement('button')
  save.textContent = 'Save'
  save.title = 'Save the numbers of the day as a text file'
  save.onclick = (event) => {
    event.stopPropagation()
    const text = [title, '', ...lines.map(([count, what]) => `${count} ${what}`)].join('\n')
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }))
    const two = (value: number) => String(value).padStart(2, '0')
    const now = new Date()
    // A folder's slashes, or any character a file name may not hold, become dashes.
    link.download = `${title.replace(/[\\/:*?"<>|]/g, '-')} ${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())} ${two(now.getHours())}h${two(now.getMinutes())}.txt`
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 10_000)
  }
  card.replaceChildren(heading, ...rows, save)
  card.hidden = false
  card.onclick = hideRecap
  clearTimeout(hiding)
  hiding = window.setTimeout(hideRecap, RECAP_MS)
}

export function hideRecap() {
  card.hidden = true
  clearTimeout(hiding)
}
