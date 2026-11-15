import './legend.css'
import { LOT_STEPS } from '../model/growth'
import { OPEN_MS } from '../model/sessions'
import { CARTLOAD, IDLE_AFTER_MS } from '../model/village'
import { hideRecap } from './recap'

// What is what, as in the encyclopedia of a management game: closed until asked for, it takes no room.
const card = document.createElement('section')
card.id = 'legend'
card.hidden = true
const heading = card.appendChild(document.createElement('h2'))
heading.textContent = 'What is what'
const hours = (ms: number) => ms / 3_600_000
const LINES: [thing: string, meaning: string][] = [
  ['A present', 'a published version, wrapped in the colour of its workshop'],
  ['A workshop', `a task type of the project; it takes a larger parcel at ${LOT_STEPS.join(' and ')} presents in a day`],
  ['The pile', `the day's presents, on the plaza; each ${CARTLOAD} go to the warehouse as a cartload`],
  ['A sack from the warehouse', 'the work of other workshops a version was made from (not shown in replays)'],
  ['A parachute, a drone', 'a version from an ingest task or from no workshop; one from the render farm'],
  ['A red bubble ↩', 'versions of the workshop sent back'],
  ['A green light', `someone saved a workfile there in the last ${OPEN_MS / 60_000} minutes`],
  ['The open-air review', 'versions in a review session; “live” while reviewers act on them'],
  ['The canoe', 'versions delivered'],
  ['The people', `artists who published in the last ${hours(IDLE_AFTER_MS)} hours, at their workshop or at the review`],
  ['The bar of a replay', 'drag it to go back or forth, hold it to pause; ← and → too'],
  ['Keys', '1, 2, 3: the lands · R: replay · space: the whole village · Esc: back · ?: this card'],
]
const list = card.appendChild(document.createElement('dl'))
for (const [thing, meaning] of LINES) {
  list.appendChild(document.createElement('dt')).textContent = thing
  list.appendChild(document.createElement('dd')).textContent = meaning
}
document.getElementById('hud')!.after(card)
card.onclick = () => toggleLegend(false)
// The ? key opens or closes it; Escape closes it, and only it: listened to before the village, which would leave.
addEventListener('keydown', (event) => {
  const isTyping = event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement || event.target instanceof HTMLTextAreaElement
  if (event.key === '?' && !isTyping) toggleLegend()
  else if (event.key === 'Escape' && !card.hidden) {
    event.stopImmediatePropagation()
    toggleLegend(false)
  }
})

/** Open or close the card, or turn it over when nothing says which; `onToggle` hears of it. */
export function toggleLegend(isOpen = card.hidden === true) {
  card.hidden = !isOpen
  // One card at a time in the middle of the screen.
  if (isOpen) hideRecap()
  onToggle(isOpen)
}
let onToggle = (_isOpen: boolean) => {}
/** Be told when the card opens or closes: the tool that opens it looks pressed in. */
export const onLegend = (listener: (isOpen: boolean) => void) => (onToggle = listener)
