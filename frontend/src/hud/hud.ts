import './hud.css'
import { SPANS, type Span } from '../model/span'
import { play, setSound } from '../sound'
import { store, stored } from '../memory'
import { fileName } from '../model/time'
import { isModified, isTyping } from './keys'
import { announce } from './feed'

// The plaque at the top of the screen: the way back, where we are, the count of the day, a folder to narrow the view to.
// The tools in the bottom right corner: replay the day, the info view, a photo, the sound, the snow.
const back = document.createElement('button')
const title = document.createElement('h1')
// Which version of the addon is installed, said when the plaque is pointed at: AYON serves it from /addons/village/<version>/.
// And the keys of the game, for who does not point at the tools one by one.
title.title = `Village addon ${location.pathname.match(/\/addons\/village\/([^/]+)\//)?.[1] ?? '(development)'}\nKeys: 1, 2, 3 the lands · R replay · ← → along a replay · space the whole village · I info · P photo · M sound · S snow · F frames a second · D showcase · ↑ ↓ Enter / in a ledger · ← → Enter pick a village in the valley · Esc back`
const score = document.createElement('div')
score.className = 'score'
// The folder to narrow the view to: a wooden menu, as the replay's, opening under its button.
const folders = document.createElement('div')
folders.className = 'folders'
const folderButton = folders.appendChild(document.createElement('button'))
const folderList = folders.appendChild(document.createElement('div'))
folderList.className = 'list'
folderList.hidden = true
folderButton.onclick = () => (folderList.hidden = !folderList.hidden)
/** The folder picked, '' for all; and what the menu was last built from. */
let pickedFolder = ''
let folderMenu = ''
const sound = document.createElement('button')
const snow = document.createElement('button')
const replay = document.createElement('button')
const info = document.createElement('button')
info.textContent = 'Info'
info.title = 'Show how many versions each workshop published, on a colour as warm as it was busy (I)'
/** The info view is remembered by this browser, as the snow is. */
const INFO_KEY = 'village-info'
const showInfo = (isOn: boolean) => {
  document.body.classList.toggle('info', isOn)
  info.setAttribute('aria-pressed', String(isOn))
}
showInfo(stored(INFO_KEY) === 'true')
info.onclick = () => {
  showInfo(!document.body.classList.contains('info'))
  store(INFO_KEY, String(document.body.classList.contains('info')))
}
const photo = document.createElement('button')
photo.textContent = 'Photo'
photo.title = 'Save a picture of the village, without the signs (P)'
replay.hidden = true
// The replay menu opens over its button: today live, the last day, the last week.
const spans = document.createElement('div')
spans.className = 'spans'
spans.hidden = true
folders.hidden = true
document.getElementById('hud')!.append(back, title, score, folders)
// What opens at the top of the screen (the ledger, the card of the day) comes under the plaque, however many lines it takes.
const plaque = document.getElementById('hud')!
new ResizeObserver(() => document.documentElement.style.setProperty('--under-plaque', `${plaque.offsetTop + plaque.offsetHeight + 8}px`)).observe(plaque)
document.getElementById('tools')!.append(spans, replay, info, photo, sound, snow)

// An open menu closes when the player presses anywhere else, as in any game.
addEventListener('pointerdown', (event) => {
  const target = event.target as Node
  if (!folders.contains(target)) folderList.hidden = true
  if (!spans.contains(target) && !replay.contains(target)) spans.hidden = true
  // Any button of the game knocks softly, when the sound is on.
  if (event.button === 0 && target instanceof Element && target.closest('button:not(:disabled)')) play('click')
})
// Escape closes an open menu, and only it: listened to before the village, which would close the ledger or leave.
addEventListener('keydown', (event) => {
  if (event.key !== 'Escape' || (folderList.hidden && spans.hidden)) return
  event.stopImmediatePropagation()
  folderList.hidden = spans.hidden = true
})

// I, P, M and S press the tools, as in a game: the info view, the photo, the sound, the snow. Not while something is typed.
addEventListener('keydown', (event) => {
  if (isTyping(event) || isModified(event) || event.repeat) return
  const tool = { i: info, p: photo, m: sound, s: snow }[event.key.toLowerCase()]
  if (tool && !tool.hidden) tool.click()
})

// The sound is off until asked for.
let isSoundOn = false
sound.onclick = () => {
  isSoundOn = !isSoundOn
  press(sound, 'Sound', isSoundOn)
  setSound(isSoundOn)
}

/** A tool is a small picture that looks pressed in while it is on; its name and state are said when pointed at. */
/** The tools that are on or off: their picture, and the key that presses them. */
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
    // Stamped in its corner with where and when, on a wooden plate, as a postcard of the village.
    shot.onload = () => {
      const canvas = document.createElement('canvas')
      ;[canvas.width, canvas.height] = [shot.width, shot.height]
      const pen = canvas.getContext('2d')!
      pen.drawImage(shot, 0, 0)
      const size = Math.round(Math.max(14, shot.height / 40))
      const stamp = `${title} · ${now.toLocaleDateString('en', { day: 'numeric', month: 'short', year: 'numeric' })} ${now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
      pen.font = `bold ${size}px Georgia, serif`
      const [width, margin] = [pen.measureText(stamp).width + size * 1.4, size]
      pen.fillStyle = '#6b4a2f'
      pen.strokeStyle = '#3d2a1a'
      pen.lineWidth = Math.max(2, size / 6)
      pen.beginPath()
      pen.roundRect(canvas.width - width - margin, canvas.height - size * 2.2 - margin, width, size * 2.2, size / 2)
      pen.fill()
      pen.stroke()
      pen.fillStyle = '#fff6dc'
      pen.textBaseline = 'middle'
      pen.fillText(stamp, canvas.width - width - margin + size * 0.7, canvas.height - size * 1.1 - margin)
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

// The bar of a replay, in the bottom left corner: from the first version to the end, the knob where the replay is.
const timeline = document.createElement('div')
timeline.id = 'timeline'
timeline.hidden = true
const [start, end, track] = [document.createElement('span'), document.createElement('span'), document.createElement('input')]
track.type = 'range'
track.max = '1000'
track.setAttribute('aria-label', 'Moment of the replay: drag to replay from another moment')
// Under the knob, a small mark for each version, in its colour: the busy moments of the day show at a glance.
const marks = document.createElement('div')
marks.className = 'marks'
const rail = document.createElement('div')
rail.className = 'rail'
// Over the rail, where the pointer is: the hour there, and the version marked there if any.
const peek = document.createElement('span')
peek.className = 'peek'
peek.hidden = true
rail.append(marks, track, peek)
// After the bar: how fast the replay runs, and a way to skip to its end.
const [speed, skip] = [document.createElement('button'), document.createElement('button')]
skip.textContent = '⏭'
skip.title = 'Skip to the end of the replay'
skip.setAttribute('aria-label', skip.title)
timeline.append(start, rail, end, speed, skip)
document.getElementById('tools')!.before(timeline)
/** A mark closer than this to the pointer is the one pointed at. */
const NEAR_PX = 3
/** The width of the knob, as drawn by hud.css. */
const THUMB_PX = 18
/** Whether the player holds the knob: the replay waits, and the bar is not moved under their finger. */
let isHeld = false

/** How fast a replay can run: a press on the speed button goes to the next. */
const SPEEDS = [1, 2, 4]
const SPEED_KEY = 'village-replay-speed'

/** The bar of a replay, as offered by the village. */
interface Timeline {
  /** Told each move along the bar, as a fraction of it, and whether the knob is still held. */
  onSeek: (fraction: number, isHeld: boolean) => void
  /** Told each change of speed. */
  onSpeed: (speed: number) => void
  /** The moments at either end of the bar. */
  from: string
  to: string
  /** Each version, where it leaves along the bar, in its colour, its name and its workshop. */
  versions: { at: number; color: string; name: string; taskType: string | null }[]
  /** Told the workshop of the version pointed at on the bar, or none any more. */
  onPoint: (taskType?: string | null) => void
  /** The days the bar goes through, each where it begins: a replay over several days. */
  days: { at: number; label: string }[]
  /** The hour at a fraction of the bar, said when pointed at. */
  hourAt: (fraction: number) => string
}

/** Offer the bar of a replay, at its first speed; without one, the bar is withdrawn. */
export function offerTimeline(bar?: Timeline) {
  timeline.hidden = !bar
  isHeld = false
  if (!bar) return
  const { onSeek, onSpeed, from, to, versions, hourAt, days, onPoint } = bar
  start.textContent = from
  end.textContent = to
  // The speed last chosen is kept by this browser, as the snow is: a replay starts at it.
  let pace = Math.max(0, SPEEDS.indexOf(Number(stored(SPEED_KEY))))
  const showSpeed = () => {
    speed.textContent = `×${SPEEDS[pace]}`
    speed.title = `Replay speed: ×${SPEEDS[pace]}`
  }
  showSpeed()
  if (pace) onSpeed(SPEEDS[pace])
  speed.onclick = () => {
    pace = (pace + 1) % SPEEDS.length
    showSpeed()
    onSpeed(SPEEDS[pace])
    store(SPEED_KEY, String(SPEEDS[pace]))
  }
  skip.onclick = () => onSeek(1, false)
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
    peek.textContent = `${hourAt(fraction)}${near ? ` · ${near.name}` : ''}`
    // Its workshop lights up, as from a ledger.
    onPoint(near?.taskType)
    peek.style.left = `${event.clientX - left}px`
    peek.hidden = false
  }
  track.onpointerleave = () => {
    peek.hidden = true
    onPoint()
  }
  const seek = () => onSeek(Number(track.value) / 1000, isHeld)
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
  // Let go, with or without moving, once: the replay goes on from there.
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
  replay.title = isReplaying ? 'Replaying the day: use the bar to move along it' : 'Replay the day, or the last day or week (R)'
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
export function showScore(counters: { name: string; count: number | string; about: string; onClick?: () => void }[] = []) {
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
  if (folders.hidden) folderList.hidden = true
  const options = ['', ...paths]
  // The picked folder is gone, with its last publish: the view is on the whole project again.
  if (!options.includes(pickedFolder)) {
    pickedFolder = ''
    onPick?.('')
  }
  folderButton.textContent = `${pickedFolder || 'All folders'} ▾`
  // The first level only, and the folders within the one picked: a project of hundreds of shots stays a short list.
  const parentOf = (path: string) => path.slice(0, path.lastIndexOf('/'))
  const open = parentOf(pickedFolder) || pickedFolder
  const shown = options.filter((path) => !parentOf(path) || parentOf(path) === open)
  // Rebuilt only when the list or the pick changes, so that it does not change under the player's finger.
  const menu = [pickedFolder, ...shown].join('\n')
  if (menu === folderMenu) return
  folderMenu = menu
  folderList.replaceChildren(
    ...shown.map((path) => {
      const choice = document.createElement('button')
      // A folder within another is set in, and named by its own part.
      if (parentOf(path)) choice.className = 'within'
      choice.textContent = parentOf(path) ? `└ ${path.slice(parentOf(path).length + 1)}` : path || 'All folders'
      choice.setAttribute('aria-pressed', String(path === pickedFolder))
      choice.onclick = () => {
        folderList.hidden = true
        pickedFolder = path
        onPick?.(path)
      }
      return choice
    }),
  )
}
