import './hud.css'
import { SPANS, type Span } from '../model/span'
import { setSound } from '../sound'
import { announce } from './feed'

// The plaque at the top of the screen: the way back, where we are, the score, the hours of the day, a folder to narrow the view to.
// The tools in the bottom right corner: replay the day, the sound, the snow.
const back = document.createElement('button')
const title = document.createElement('h1')
const score = document.createElement('div')
score.className = 'score'
const hours = document.createElement('div')
hours.className = 'hours'
hours.hidden = true
const folders = document.createElement('select')
const sound = document.createElement('button')
const snow = document.createElement('button')
const replay = document.createElement('button')
replay.hidden = true
// The replay menu opens over its button: today live, the last day, the last week.
const spans = document.createElement('div')
spans.className = 'spans'
spans.hidden = true
folders.hidden = true
document.getElementById('hud')!.append(back, title, score, hours, folders)
document.getElementById('tools')!.append(spans, replay, sound, snow)

// The sound is off until asked for.
let isSoundOn = false
sound.onclick = () => {
  isSoundOn = !isSoundOn
  press(sound, 'Sound', isSoundOn)
  setSound(isSoundOn)
}

/** A tool says whether it is on, and looks pressed in when it is. */
function press(tool: HTMLElement, name: string, isOn: boolean) {
  tool.textContent = `${name}: ${isOn ? 'on' : 'off'}`
  tool.setAttribute('aria-pressed', String(isOn))
}
press(sound, 'Sound', false)

const SNOW_KEY = 'village-snow'

/**
 * Offer the snow: off until asked for, and remembered by this browser for the next visit.
 * `onChoice` is told the choice now and each time it changes.
 */
export function offerSnow(onChoice: (isSnowy: boolean) => void) {
  let isSnowy = false
  const choose = (choice: boolean) => {
    isSnowy = choice
    press(snow, 'Snow', isSnowy)
    onChoice(isSnowy)
  }
  // A browser may refuse to remember: the snow is then simply off at the next visit.
  let remembered = false
  try {
    remembered = localStorage.getItem(SNOW_KEY) === 'true'
  } catch {
    // Not remembered, and that is all.
  }
  choose(remembered)
  snow.onclick = () => {
    choose(!isSnowy)
    try {
      localStorage.setItem(SNOW_KEY, String(isSnowy))
    } catch {
      // Not remembered, and that is all.
    }
  }
}

/** Make the first counter of the score jump: something was just added to it. */
export function pulseScore() {
  const counter = score.firstElementChild as HTMLElement | null
  if (!counter) return
  // Taken off and put back, so that the animation starts again.
  counter.classList.remove('pulse')
  void counter.offsetWidth
  counter.classList.add('pulse')
}

/**
 * Offer the replay menu: live, the last day, the last week. `onPick` is told the span picked: the one shown now
 * is seen again from its start, another is shown instead. Without `onPick`, the menu is withdrawn.
 */
export function offerReplay(onPick?: (span: Span) => void, shown: Span = 'live', isReplaying = false) {
  replay.hidden = !onPick
  replay.disabled = isReplaying
  replay.textContent = isReplaying ? 'Replaying…' : `${shown === 'live' ? 'Replay' : SPANS[shown].label} ▾`
  if (!onPick || isReplaying) spans.hidden = true
  replay.onclick = () => (spans.hidden = !spans.hidden)
  spans.replaceChildren(
    ...(Object.keys(SPANS) as Span[]).map((span) => {
      const choice = document.createElement('button')
      choice.textContent = span === shown ? `${span === 'live' ? 'Replay today' : `Replay ${SPANS[span].label.toLowerCase()}`} again` : span === 'live' ? 'Live: today' : `Replay ${SPANS[span].label.toLowerCase()}`
      choice.setAttribute('aria-pressed', String(span === shown))
      choice.onclick = () => {
        spans.hidden = true
        onPick?.(span)
      }
      return choice
    }),
  )
}

/**
 * The day's score: a small counter for each thing counted, named in a word, with more about it when pointed at.
 * A click on one does its `onClick`, or says in the news what it counts. None over the valley.
 */
export function showScore(counters: { name: string; count: number; about: string; onClick?: () => void }[] = []) {
  score.hidden = counters.length === 0
  // Counters are kept from one telling to the next, so that one being pointed at or pressed is still there.
  while (score.children.length > counters.length) score.lastElementChild!.remove()
  while (score.children.length < counters.length) score.appendChild(document.createElement('span')).append('', document.createElement('small'))
  counters.forEach(({ name, count, about, onClick }, nth) => {
    const counter = score.children[nth] as HTMLElement
    counter.firstChild!.textContent = String(count)
    counter.lastElementChild!.textContent = name
    counter.title = about
    // On a tablet nothing hovers: a tap that leads nowhere says it in the news.
    counter.onclick = onClick ?? (() => announce(`${about}: ${count}`))
  })
}

/**
 * The shape of the day: a bar for each hour, as tall as its share of the busiest one. A bar says what its `label` says,
 * and answers a click. `about` is said of the whole strip. Without any bar, the strip is hidden.
 */
export function showHours(bars: { label: string; count: number; onClick: () => void }[] = [], about = '') {
  const most = Math.max(1, ...bars.map(({ count }) => count))
  hours.hidden = bars.length === 0
  hours.title = about
  // On a tablet nothing hovers: a tap between the bars says it in the news.
  hours.onclick = (event) => {
    if (event.target === hours && about) announce(about)
  }
  // Bars are kept from one telling to the next, so that one being pressed is still there on release.
  while (hours.children.length > bars.length) hours.lastElementChild!.remove()
  while (hours.children.length < bars.length) hours.append(document.createElement('button'))
  bars.forEach(({ label, count, onClick }, nth) => {
    const bar = hours.children[nth] as HTMLButtonElement
    bar.title = label
    // The busiest hour fills the plate; an hour with a single present still stands clear of an empty one.
    bar.style.setProperty('--share', count ? `${Math.max(15, Math.round((count / most) * 100))}%` : '0%')
    bar.onclick = onClick
  })
}

/** Say where we are, with the way back if there is one. */
export function showPlaque(text: string, wayBack?: { label: string; onClick: () => void }) {
  title.textContent = text
  back.hidden = !wayBack
  if (wayBack) {
    back.textContent = `‹ ${wayBack.label}`
    back.onclick = wayBack.onClick
  }
}

/**
 * Offer to narrow the view to one folder, or to none: `onPick` then receives ''.
 * Without any folder to offer, the choice is hidden.
 */
export function offerFolders(paths: string[], onPick?: (path: string) => void) {
  folders.hidden = paths.length === 0
  folders.onchange = () => onPick?.(folders.value)

  // Rebuilt only when the list changes, so that it does not close under the player's finger.
  const options = ['', ...paths]
  if (options.join('\n') === [...folders.options].map((option) => option.value).join('\n')) return
  const picked = folders.value
  folders.replaceChildren(...options.map((path) => new Option(path || 'All folders', path)))
  folders.value = options.includes(picked) ? picked : ''
  // The picked folder is gone, with its last publish: the view is on the whole project again.
  if (folders.value !== picked) onPick?.('')
}
