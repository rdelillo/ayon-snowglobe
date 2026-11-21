import './hud.css'
import { SPANS, type Span } from '../model/span'
import { play, setSound } from '../sound'
import { store, stored } from '../memory'
import { fileName, hourAt } from '../model/time'
import { isModified, isTyping } from './keys'

// The tools, round buttons in the top right corner: the layers of the map, the news, the snow, the sound, a photo.
// The time has its own bar, at the foot of the screen.
// The project and the folders are AYON's own, around the tab: nothing here repeats them.
const tools = document.getElementById('tools')!
// Which version of the addon is installed, and the keys of the game, said when the clock is pointed at:
// AYON serves the addon from /addons/village/<version>/.
const ABOUT = `Village addon ${location.pathname.match(/\/addons\/village\/([^/]+)\//)?.[1] ?? '(development)'}\nKeys: R replay · ← → along a replay · space the whole village · I activity layer · N news · P photo · M sound · S snow · F frames a second · D showcase · ↑ ↓ Enter / in a ledger · Esc close`

/** The pictures of the tools, drawn in the colour of their text. */
const ICONS = {
  photo: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
  news: '<path d="M4 5h16v11H10l-4 4v-4H4z"/><path d="M8 9h8M8 12h5"/>',
  layers: '<path d="M12 3 3 8l9 5 9-5z"/><path d="m3 13 9 5 9-5"/>',
}
/** A round tool showing a picture. */
function iconButton(icon: keyof typeof ICONS): HTMLButtonElement {
  const button = document.createElement('button')
  button.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${ICONS[icon]}</svg>`
  return button
}
const photo = iconButton('photo')
photo.title = 'Save a picture of the village, without the signs (P)'
photo.setAttribute('aria-label', photo.title)
const sound = document.createElement('button')
const snow = document.createElement('button')
// The news of the village, in bubbles in the bottom left corner: shown until hidden, and remembered by this browser.
const news = iconButton('news')
const NEWS_KEY = 'village-news-hidden'
const showNews = (isShown: boolean) => {
  document.body.classList.toggle('quiet', !isShown)
  news.setAttribute('aria-pressed', String(isShown))
  news.title = `News: ${isShown ? 'shown' : 'hidden'} (N)`
  news.setAttribute('aria-label', news.title)
}
showNews(stored(NEWS_KEY) !== 'true')
news.onclick = () => {
  const wasHidden = document.body.classList.contains('quiet')
  showNews(wasHidden)
  store(NEWS_KEY, String(!wasHidden))
}
// The layers of the map, as in a city builder: each lights the ground of the workshops by one thing. Its menu opens under it.
const layers = iconButton('layers')
const layerMenu = document.createElement('div')
layerMenu.className = 'spans'
layerMenu.hidden = true
layers.onclick = () => {
  layerMenu.hidden = !layerMenu.hidden
  layers.setAttribute('aria-expanded', String(!layerMenu.hidden))
}
// What the layer shown is, in a word, under the tools.
const legend = Object.assign(document.createElement('div'), { id: 'legend', hidden: true })
document.body.append(legend)
tools.append(layerMenu, layers, news, snow, sound, photo)
// What opens at the top of the screen (the ledger, the card of the day) comes under the tools.
new ResizeObserver(() => document.documentElement.style.setProperty('--under-tools', `${tools.offsetTop + tools.offsetHeight + 8}px`)).observe(tools)

/** A layer of the map: none, the activity of each workshop, what was sent back, what is in review. */
export type Layer = '' | 'activity' | 'sentBack' | 'review'
const LAYERS: { layer: Layer; label: string; swatch: string }[] = [
  { layer: 'activity', label: 'Activity', swatch: 'linear-gradient(90deg, #5fb84a, #e8c23a, #f0802a)' },
  { layer: 'sentBack', label: 'Sent back', swatch: '#e8452f' },
  { layer: 'review', label: 'In review', swatch: '#ffd75e' },
  { layer: '', label: 'None', swatch: 'transparent' },
]
/** The layer shown is remembered by this browser, as the snow is. */
const LAYER_KEY = 'village-layer'
let layer: Layer = LAYERS.find(({ layer }) => layer === stored(LAYER_KEY))?.layer ?? ''
let onLayer: (layer: Layer) => void = () => {}
function showLayer(next: Layer) {
  layer = next
  store(LAYER_KEY, layer || undefined)
  // The signs follow the layer by the page's own attribute: see hud.css.
  if (layer) document.body.dataset.layer = layer
  else delete document.body.dataset.layer
  const { label } = LAYERS.find((each) => each.layer === layer)!
  layers.setAttribute('aria-pressed', String(!!layer))
  layers.title = `Layers of the map: ${layer ? label : 'none'} (I for the activity)`
  layers.setAttribute('aria-label', layers.title)
  layerMenu.replaceChildren(
    ...LAYERS.map((each) => {
      const choice = document.createElement('button')
      const swatch = document.createElement('i')
      swatch.style.background = each.swatch
      choice.append(swatch, each.label)
      choice.setAttribute('aria-pressed', String(each.layer === layer))
      choice.onclick = () => {
        layerMenu.hidden = true
        layers.setAttribute('aria-expanded', 'false')
        showLayer(each.layer)
        // The choice is gone with its menu: the keyboard comes back to the button.
        layers.focus()
      }
      return choice
    }),
  )
  onLayer(layer)
}
showLayer(layer)
/** I shows the activity, or no layer. */
const toggleActivity = () => showLayer(layer === 'activity' ? '' : 'activity')

/** Follow the layer of the map picked: told it at once, then at each change. */
export function offerLayers(onChange: (layer: Layer) => void) {
  onLayer = onChange
  onChange(layer)
}

/** Say what the layer shown is, under the tools; nothing without a layer. */
export function showLegend(text: string) {
  legend.textContent = text
  legend.hidden = !text
}

// An open menu closes when the player presses anywhere else, as in any game.
addEventListener('pointerdown', (event) => {
  const target = event.target as Node
  if (!periods.contains(target) && !period.contains(target)) periods.hidden = true
  if (!layerMenu.contains(target) && !layers.contains(target)) layerMenu.hidden = true
  // Any button of the game knocks softly, when the sound is on.
  if (event.button === 0 && target instanceof Element && target.closest('button:not(:disabled)')) play('click')
})
// Escape closes an open menu, and only it: listened to before the village, which would close the ledger or leave.
addEventListener('keydown', (event) => {
  if (event.key !== 'Escape' || (periods.hidden && layerMenu.hidden)) return
  event.stopImmediatePropagation()
  periods.hidden = layerMenu.hidden = true
})

// I shows the activity layer; N, P, M and S press the tools, as in a game: the news, the photo, the sound, the snow. Not while something is typed.
addEventListener('keydown', (event) => {
  if (isTyping(event) || isModified(event) || event.repeat) return
  const key = event.key.toLowerCase()
  if (key === 'i') return toggleActivity()
  const tool = { n: news, p: photo, m: sound, s: snow }[key]
  if (tool && !tool.hidden) tool.click()
})

// The sound is off until asked for.
let isSoundOn = false
sound.onclick = () => {
  isSoundOn = !isSoundOn
  press(sound, 'Sound', isSoundOn)
  setSound(isSoundOn)
}

/** The tools that are on or off: their picture, and the key that presses them. Pressed in while on; their name and state said when pointed at. */
const TOGGLES: Record<string, { picture: string; key: string }> = { Sound: { picture: '♪', key: 'M' }, Snow: { picture: '❄', key: 'S' } }

function press(tool: HTMLElement, name: string, isOn: boolean) {
  const { picture, key } = TOGGLES[name]
  tool.textContent = picture
  tool.title = `${name}: ${isOn ? 'on' : 'off'} (${key})`
  tool.setAttribute('aria-label', tool.title)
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
  choose(stored(SNOW_KEY) === 'true')
  snow.onclick = () => {
    choose(!isSnowy)
    store(SNOW_KEY, String(isSnowy))
  }
}

/** The photo tool: `take` gives the picture, which is saved under `name` and a time stamp. */
export function offerPhoto(take: () => string, name: () => string) {
  photo.onclick = () => {
    const [shot, title, now] = [new Image(), name(), new Date()]
    // Stamped in its corner with where and when, on a pill of dark glass, as the rest of the game.
    shot.onload = () => {
      const canvas = document.createElement('canvas')
      ;[canvas.width, canvas.height] = [shot.width, shot.height]
      const pen = canvas.getContext('2d')!
      pen.drawImage(shot, 0, 0)
      const size = Math.round(Math.max(14, shot.height / 40))
      const stamp = `${title} · ${now.toLocaleDateString('en', { day: 'numeric', month: 'short', year: 'numeric' })} ${now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
      pen.font = `600 ${size}px system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif`
      const [width, margin] = [pen.measureText(stamp).width + size * 1.6, size]
      pen.fillStyle = '#1c1612e0'
      pen.beginPath()
      pen.roundRect(canvas.width - width - margin, canvas.height - size * 2.2 - margin, width, size * 2.2, size * 1.1)
      pen.fill()
      pen.fillStyle = '#f6efe0'
      pen.textBaseline = 'middle'
      pen.fillText(stamp, canvas.width - width - margin + size * 0.8, canvas.height - size * 1.1 - margin)
      // Handed over as a file, not as a long text of the picture: a large screen makes a large picture.
      canvas.toBlob((picture) => {
        if (!picture) return
        const link = document.createElement('a')
        link.href = URL.createObjectURL(picture)
        // Named by the time on the reader's clock, as the stamp is.
        link.download = `${fileName(title, now)}.png`
        link.click()
        setTimeout(() => URL.revokeObjectURL(link.href), 10_000)
      }, 'image/png')
    }
    shot.src = take()
  }
}

// The bar of time, at the foot of the screen, as the speeds of a city builder: live or not, the clock, the replay's
// knob along its rail and its speeds, and the stretch of time shown.
const timeline = document.createElement('div')
timeline.id = 'timeline'
timeline.hidden = true
const element = <K extends keyof HTMLElementTagNameMap>(tag: K, className = '', textContent = '') => Object.assign(document.createElement(tag), { className, textContent })
const live = element('button', 'live')
live.append(element('i'), 'LIVE')
const clock = element('b', 'clock')
clock.title = ABOUT
const again = element('button', 'again', '↺')
again.title = 'Replay the stretch of time shown (R)'
again.setAttribute('aria-label', again.title)
const track = element('input')
track.type = 'range'
track.max = '1000'
track.setAttribute('aria-label', 'Moment of the replay: drag to replay from another moment')
// Under the knob, a small mark for each version, in its colour: the busy moments of the day show at a glance.
const marks = element('div', 'marks')
const rail = element('div', 'rail')
// Over the rail, where the pointer is: the hour there, and the version marked there if any.
const peek = element('span', 'peek')
peek.hidden = true
rail.append(marks, track, peek)
// Pause, then the speeds of a replay, as in a game.
const SPEEDS = [1, 2, 4]
const SPEED_KEY = 'village-replay-speed'
const pause = element('button', '', '⏸')
pause.title = 'Pause the replay'
const paces = SPEEDS.map((speed, nth) => {
  const button = element('button', '', '▶'.repeat(nth + 1))
  button.title = `Replay at ×${speed}`
  return button
})
const speeds = element('div', 'speeds')
speeds.append(pause, ...paces)
for (const button of [pause, ...paces]) button.setAttribute('aria-label', button.title)
const period = element('button', 'period')
const periods = element('div', 'spans')
periods.hidden = true
period.onclick = () => (periods.hidden = !periods.hidden)
timeline.append(live, clock, again, rail, speeds, period, periods)
tools.before(timeline)
// Out of a replay, the clock is the real one.
setInterval(() => !current && (clock.textContent = hourAt(Date.now())), 10_000)
/** A mark closer than this to the pointer is the one pointed at. */
const NEAR_PX = 3
/** The width of the knob, as drawn by hud.css. */
const THUMB_PX = 18
/** Whether the player holds the knob: the replay waits, and the bar is not moved under their finger. */
let isHeld = false
/** The replay under way, if any; whether it is paused, and at which speed it runs. */
let current: Timeline | undefined
let isPaused = false
let pace = Math.max(0, SPEEDS.indexOf(Number(stored(SPEED_KEY))))

/** The replay, as offered by the village. */
interface Timeline {
  /** Told each move along the bar, as a fraction of it, and whether the replay is held there. */
  onSeek: (fraction: number, isHeld: boolean) => void
  /** Told each change of speed. */
  onSpeed: (speed: number) => void
  /** Told when the replay is paused, or goes on: it stays where it is. */
  onPause: (isPaused: boolean) => void
  /** Each version, where it leaves along the bar, in its colour, its name and its workshop. */
  versions: { at: number; color: string; name: string; taskType: string | null }[]
  /** Told the workshop of the version pointed at on the bar, or none any more. */
  onPoint: (taskType?: string | null) => void
  /** The days the bar goes through, each where it begins: a replay over several days. */
  days: { at: number; label: string }[]
  /** The moment at a fraction of the bar, said when pointed at. */
  hourAt: (fraction: number) => string
}

/** Show which speed the replay runs at, or that it is paused. */
function showSpeeds() {
  pause.setAttribute('aria-pressed', String(!!current && isPaused))
  paces.forEach((button, nth) => button.setAttribute('aria-pressed', String(!!current && !isPaused && nth === pace)))
  for (const button of [pause, ...paces]) button.disabled = !current
}
pause.onclick = () => {
  if (!current) return
  isPaused = !isPaused
  current.onPause(isPaused)
  showSpeeds()
}
paces.forEach((button, nth) => {
  button.onclick = () => {
    if (!current) return
    pace = nth
    store(SPEED_KEY, String(SPEEDS[pace]))
    current.onSpeed(SPEEDS[pace])
    // A speed picked while paused goes on at that speed.
    if (isPaused) current.onPause(false)
    isPaused = false
    showSpeeds()
  }
})

/** Offer the rail of a replay, at the speed last chosen; without one, the bar is back to the real time. */
export function offerTimeline(bar?: Timeline) {
  current = bar
  isHeld = isPaused = false
  timeline.classList.toggle('replaying', !!bar)
  rail.hidden = !bar
  showSpeeds()
  if (!bar) {
    clock.textContent = hourAt(Date.now())
    clock.title = ABOUT
    return
  }
  const { onSeek, onSpeed, versions, hourAt: momentAt, days, onPoint } = bar
  if (pace) onSpeed(SPEEDS[pace])
  marks.replaceChildren(
    ...versions.map(({ at, color }) => {
      const mark = document.createElement('i')
      mark.style.setProperty('--at', String(at))
      mark.style.background = color
      return mark
    }),
    // Each midnight: a taller stroke, with the name of the day it starts.
    ...days.map(({ at, label }) => {
      const day = document.createElement('b')
      day.style.setProperty('--at', String(at))
      day.dataset.label = label
      return day
    }),
  )
  // The thumb's centre runs from half its width to the other end less half its width: the pointer is read the same way.
  track.onpointermove = (event) => {
    const { left, width } = track.getBoundingClientRect()
    const fraction = Math.min(1, Math.max(0, (event.clientX - left - THUMB_PX / 2) / (width - THUMB_PX)))
    // The version marked under the pointer, if one is close enough to be pointed at.
    const near = versions.find(({ at }) => Math.abs(at - fraction) * (width - THUMB_PX) < NEAR_PX)
    peek.textContent = `${momentAt(fraction)}${near ? ` · ${near.name}` : ''}`
    // Its workshop lights up, as from a ledger.
    onPoint(near?.taskType)
    peek.style.left = `${event.clientX - left}px`
    peek.hidden = false
  }
  track.onpointerleave = () => {
    peek.hidden = true
    onPoint()
  }
  const seek = () => onSeek(Number(track.value) / 1000, isHeld || isPaused)
  // The knob keeps the pointer until it is let go, wherever that is.
  track.onpointerdown = (event) => {
    isHeld = true
    // A pointer already gone, as a press made by a script, cannot be held: the knob works without.
    try {
      track.setPointerCapture(event.pointerId)
    } catch {
      // Let go wherever it is, then.
    }
  }
  track.oninput = seek
  // Let go, with or without moving, once: the replay goes on from there, unless it is paused.
  track.onpointerup = track.onpointercancel = track.onchange = () => {
    if (!isHeld) return
    isHeld = false
    seek()
    // The keys are the game's again, not the knob's.
    track.blur()
  }
}

/** Put the knob where the replay is, as a fraction of it: not while the player holds it. */
export function moveTimeline(fraction: number) {
  if (!isHeld) track.value = String(Math.round(fraction * 1000))
}

/** The moment a replay has reached, and what was published by then, on the clock of the bar. */
export function showReplayClock(moment: string, published: string) {
  clock.textContent = moment
  clock.title = `${published}\n\n${ABOUT}`
}

/**
 * Offer the stretch of time shown: today live, the last day, the last week, since the start. `onPick` is told the one
 * picked: the one shown now is seen again from its start, another is shown instead. Without `onPick`, the bar is withdrawn.
 */
export function offerReplay(onPick?: (span: Span) => void, shown: Span = 'live', isReplaying = false) {
  timeline.hidden = !onPick
  if (!onPick) periods.hidden = true
  const nameOf = (span: Span) => (span === 'live' ? 'Today' : SPANS[span].label)
  // LIVE glows while today is shown as it goes; pressed, it goes back to it, or to the end of today's replay.
  const isLive = shown === 'live' && !isReplaying
  live.classList.toggle('on', isLive)
  live.title = isLive ? 'Live: today as it goes' : shown === 'live' ? 'Back to live: the end of the replay' : 'Back to live: today as it goes'
  live.setAttribute('aria-label', live.title)
  live.onclick = () => (shown !== 'live' ? onPick?.('live') : current?.onSeek(1, false))
  again.hidden = isReplaying
  again.onclick = () => onPick?.(shown)
  period.textContent = `${nameOf(shown)} ▾`
  period.title = 'The stretch of time shown'
  periods.replaceChildren(
    ...(Object.keys(SPANS) as Span[]).map((span) => {
      const choice = document.createElement('button')
      choice.textContent = nameOf(span)
      choice.setAttribute('aria-pressed', String(span === shown))
      choice.onclick = () => {
        periods.hidden = true
        onPick?.(span)
      }
      return choice
    }),
  )
}

// The bar starts on the real time.
offerTimeline()
