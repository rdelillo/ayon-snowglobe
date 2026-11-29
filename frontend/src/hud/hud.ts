import './hud.css'
import { SPANS, type Span } from '../model/span'
import { store, stored } from '../memory'
import { hourAt, hourOf } from '../model/time'
import { isDark, nextLight, type LightMode } from '../model/light'
import { isModified, isTyping } from './keys'

// The tools, round buttons in the top right corner: the layers of the map, the news, the snow.
// The time has its own bar, at the foot of the screen.
// The project and the folders are AYON's own, around the tab: nothing here repeats them.
const tools = document.getElementById('tools')!
// Which version of the addon is installed, and the keys of the game, said when the clock is pointed at:
// AYON serves the addon from /addons/snowglobe/<version>/.
const ABOUT = `Snow Globe addon ${location.pathname.match(/\/addons\/snowglobe\/([^/]+)\//)?.[1] ?? '(development)'}\nR replay · ← → move along it · Space whole snow globe · I activity · N news · S snow · L light · C cinematic · Esc close`

/** The pictures of the tools, drawn in the colour of their text. */
const ICONS = {
  news: '<path d="M4 5h16v11H10l-4 4v-4H4z"/><path d="M8 9h8M8 12h5"/>',
  layers: '<path d="M12 3 3 8l9 5 9-5z"/><path d="m3 13 9 5 9-5"/>',
  day: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8"/>',
  night: '<path d="M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10z"/>',
  cinema: '<rect x="3" y="7" width="12" height="10" rx="2"/><path d="m15 11 6-3.5v9L15 13"/>',
}
/** A round tool showing a picture. */
function iconButton(icon: keyof typeof ICONS): HTMLButtonElement {
  const button = document.createElement('button')
  button.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${ICONS[icon]}</svg>`
  return button
}
const snow = document.createElement('button')
// The news of the snow globe, in bubbles in the bottom left corner: shown until hidden, and remembered by this browser.
const news = iconButton('news')
const NEWS_KEY = 'snowglobe-news-hidden'
const showNews = (isShown: boolean) => {
  document.body.classList.toggle('quiet', !isShown)
  news.setAttribute('aria-pressed', String(isShown))
  news.title = 'News (N)'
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
// The cinematic mode, for a screen on a wall: the camera turns on its own and goes to what happens.
// The light has its button on the bar of time, beside the clock: see offerLight.
const light = iconButton('day')
light.className = 'sky'
light.hidden = true
const cinema = iconButton('cinema')
cinema.hidden = true
tools.append(layerMenu, layers, news, snow, cinema)
// What opens at the top of the screen (the ledger) comes under the tools.
new ResizeObserver(() => document.documentElement.style.setProperty('--under-tools', `${tools.offsetTop + tools.offsetHeight + 8}px`)).observe(tools)

/** A layer of the map: none, the activity of each workshop, what was sent back, what is in review. */
export type Layer = '' | 'activity' | 'sentBack' | 'review'
const LAYERS: { layer: Layer; label: string; swatch: string }[] = [
  { layer: 'activity', label: 'Activity', swatch: 'linear-gradient(90deg, #d9c9a0, #e0a94e, #e8641c)' },
  { layer: 'sentBack', label: 'Retakes', swatch: '#c8452f' },
  { layer: 'review', label: 'In review', swatch: '#d9b25f' },
  { layer: '', label: 'None', swatch: 'transparent' },
]
/** The layer shown is remembered by this browser, as the snow is. */
const LAYER_KEY = 'snowglobe-layer'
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
  layers.title = 'Layers (I)'
  // Said in full to whoever cannot see which layer is shown.
  layers.setAttribute('aria-label', `Layers: ${layer ? label : 'none'}`)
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
})
// Escape closes an open menu, and only it: listened to before the snow globe, which would close the ledger or leave.
addEventListener('keydown', (event) => {
  if (event.key !== 'Escape' || (periods.hidden && layerMenu.hidden)) return
  event.stopImmediatePropagation()
  periods.hidden = layerMenu.hidden = true
})

// A button pressed with the mouse does not keep the keyboard: the space bar stays the snow globe's (a click made from the
// keyboard counts no press of the mouse, and keeps its button).
addEventListener('click', (event) => event.detail > 0 && event.target instanceof Element && event.target.closest('button')?.blur())

// I shows the activity layer; N, S, L and C press the tools, as in a game: the news, the snow, the light, the cinematic
// mode. Not while something is typed.
addEventListener('keydown', (event) => {
  if (isTyping(event) || isModified(event) || event.repeat) return
  const key = event.key.toLowerCase()
  if (key === 'i') return toggleActivity()
  const tool = { n: news, s: snow, l: light, c: cinema }[key]
  if (tool && !tool.hidden) tool.click()
})

/** The snow tool: pressed in while it snows; its state said when pointed at. */
function press(tool: HTMLElement, isOn: boolean) {
  tool.textContent = '❄'
  tool.title = 'Snow (S)'
  tool.setAttribute('aria-label', tool.title)
  tool.setAttribute('aria-pressed', String(isOn))
}

// Not the name it was remembered under while the snow was off until asked for: an old « off » was nobody's choice.
const SNOW_KEY = 'snowglobe-snowfall'

/**
 * Offer the snow: on until turned off, and remembered by this browser for the next visit.
 * `onChoice` is told the choice now and each time it changes.
 */
export function offerSnow(onChoice: (isSnowy: boolean) => void) {
  let isSnowy = true
  const choose = (choice: boolean) => {
    isSnowy = choice
    press(snow, isSnowy)
    onChoice(isSnowy)
  }
  // A browser may refuse to remember: the snow is then simply on again at the next visit.
  choose(stored(SNOW_KEY) !== 'false')
  snow.onclick = () => {
    choose(!isSnowy)
    store(SNOW_KEY, String(isSnowy))
  }
}

const LIGHT_KEY = 'snowglobe-light'
const LIGHTS: LightMode[] = ['live', 'day', 'night']

/**
 * Offer the light: live until another is picked, and remembered by this browser. `onChoice` is told it now and at each
 * press. One button beside the clock, a sun or a moon: what is seen now. A small orange dot on it while the light is
 * the hour's own; a press goes to the opposite of what the hour shows, the next one back to the hour's (see `nextLight`).
 */
export function offerLight(onChoice: (mode: LightMode) => void) {
  let mode = LIGHTS.find((each) => each === stored(LIGHT_KEY)) ?? 'live'
  const show = () => {
    const hour = hourOf(Date.now())
    const next = nextLight(mode, hour)
    const shown = mode === 'night' || (mode === 'live' && isDark(hour)) ? 'night' : 'day'
    light.innerHTML = iconButton(shown).innerHTML
    light.classList.toggle('live', mode === 'live')
    const what = mode === 'live' ? `live, the ${shown} of the hour` : `held to ${mode}`
    light.title = `Light: ${what}\nPress (L) for ${next === 'live' ? 'the light of the hour' : next}`
    light.setAttribute('aria-label', `Light: ${what}`)
    // Pressed in while the light is held to day or night.
    light.setAttribute('aria-pressed', String(mode !== 'live'))
  }
  light.hidden = false
  light.onclick = () => {
    mode = nextLight(mode, hourOf(Date.now()))
    store(LIGHT_KEY, mode)
    show()
    onChoice(mode)
  }
  show()
  onChoice(mode)
  // The hour goes on: the sun gives way to the moon by itself.
  setInterval(show, 60_000)
}

/**
 * Say, as the snow globe opens, that it is the player's: how to move, at the head of the screen, for a few seconds or
 * until the first press or turn of the wheel. Nothing to click.
 */
export function showWelcome() {
  const welcome = Object.assign(document.createElement('div'), { id: 'welcome' })
  welcome.innerHTML = '<b>Drag</b> to move<i></i><b>Scroll</b> to zoom<i></i><b>Right-drag</b> to turn'
  document.body.append(welcome)
  // Shown a moment after it is there, so that it fades in.
  requestAnimationFrame(() => welcome.classList.add('shown'))
  const leave = () => {
    welcome.classList.remove('shown')
    for (const doing of ['pointerdown', 'wheel']) removeEventListener(doing, leave, true)
    setTimeout(() => welcome.remove(), 900)
  }
  for (const doing of ['pointerdown', 'wheel']) addEventListener(doing, leave, true)
  setTimeout(leave, WELCOME_MS)
}
const WELCOME_MS = 7000

const CINEMA_KEY = 'snowglobe-cinema'

/**
 * Offer the cinematic mode: off until asked for, or until the mouse is left alone a minute. `onChoice` is told the choice
 * at each press; what is returned shows the mode as it is, when it ends otherwise (a hand on the map).
 */
export function offerCinema(onChoice: (isOn: boolean) => void): (isOn: boolean) => void {
  const show = (isOn: boolean) => {
    cinema.title = isOn ? 'Cinematic: on (C)' : 'Cinematic (C)'
    cinema.setAttribute('aria-label', cinema.title)
    cinema.setAttribute('aria-pressed', String(isOn))
  }
  cinema.hidden = false
  cinema.onclick = () => {
    const isOn = cinema.getAttribute('aria-pressed') !== 'true'
    show(isOn)
    onChoice(isOn)
  }
  // Never remembered from a visit to the next: the snow globe opens in the player's hands, not as a film to be clicked away.
  store(CINEMA_KEY, undefined)
  show(false)
  return show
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
// Play, as on any player: live, it replays the stretch of time shown; during a replay, it pauses it and plays it on.
// Beside it during a replay, its speed: each press goes to the next.
const SPEEDS = [1, 2, 4]
const SPEED_KEY = 'snowglobe-replay-speed'
const playButton = element('button', 'play')
const speed = element('button', 'speed')
speed.title = 'Speed'
const period = element('button', 'period')
const periods = element('div', 'spans')
periods.hidden = true
period.onclick = () => (periods.hidden = !periods.hidden)
timeline.append(live, clock, light, playButton, rail, speed, period, periods)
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

/** The replay, as offered by the snowglobe. */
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

/** What replays the stretch of time shown, out of a replay: given by the snowglobe. */
let replayShown = () => {}
/** Show what play does now, and the speed of a replay. */
function showSpeeds() {
  const isPlaying = !!current && !isPaused
  playButton.textContent = isPlaying ? '⏸' : '▶'
  playButton.title = !current ? 'Replay (R)' : isPlaying ? 'Pause' : 'Play'
  playButton.setAttribute('aria-label', playButton.title)
  speed.hidden = !current
  speed.textContent = `×${SPEEDS[pace]}`
}
playButton.onclick = () => {
  if (!current) return replayShown()
  isPaused = !isPaused
  current.onPause(isPaused)
  showSpeeds()
}
speed.onclick = () => {
  if (!current) return
  pace = (pace + 1) % SPEEDS.length
  store(SPEED_KEY, String(SPEEDS[pace]))
  current.onSpeed(SPEEDS[pace])
  showSpeeds()
}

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
  clock.title = published
}

const nameOf = (span: Span) => (span === 'live' ? 'Today' : SPANS[span].label)

/**
 * Say at once that a stretch of time was asked for and is being fetched: the bar shows its name, breathing softly,
 * until it is offered. `trouble` says that AYON did not answer, and that it is asked again.
 */
export function awaitSpan(span: Span, trouble = '') {
  timeline.hidden = false
  periods.hidden = true
  timeline.classList.add('loading')
  timeline.classList.toggle('trouble', !!trouble)
  period.textContent = `${nameOf(span)} …`
  period.title = trouble || `Loading ${nameOf(span).toLowerCase()}…`
}

/**
 * Offer the stretch of time shown: today live, the last day, the last week, since the start. `onPick` is told the one
 * picked: the one shown now is seen again from its start, another is shown instead. Without `onPick`, the bar is withdrawn.
 * While `isLoading`, AYON has not told its versions yet: the bar keeps saying so.
 */
export function offerReplay(onPick?: (span: Span) => void, shown: Span = 'live', isReplaying = false, isLoading = false) {
  timeline.hidden = !onPick
  if (!onPick) periods.hidden = true
  timeline.classList.toggle('loading', isLoading)
  timeline.classList.remove('trouble')
  // LIVE glows while today is shown as it goes; pressed, it goes back to it, or to the end of today's replay.
  const isLive = shown === 'live' && !isReplaying
  live.classList.toggle('on', isLive)
  live.title = isLive ? 'Live' : 'Back to live'
  live.setAttribute('aria-label', live.title)
  live.onclick = () => (shown !== 'live' ? onPick?.('live') : current?.onSeek(1, false))
  replayShown = () => onPick?.(shown)
  period.textContent = `${nameOf(shown)} ${isLoading ? '…' : '▾'}`
  period.title = isLoading ? `Loading ${nameOf(shown).toLowerCase()}…` : 'Period'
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
