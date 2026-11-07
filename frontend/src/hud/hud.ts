import './hud.css'
import { setSound } from '../sound'

const night = document.getElementById('night')!
/** Even the deepest night leaves the village visible. */
const DARKEST = 0.55

/** Dim the light: 0 is full daylight, 1 is the middle of the night. */
export function setDarkness(darkness: number) {
  night.style.opacity = String(darkness * DARKEST)
}

// The plaque at the top of the screen: the way back, where we are, a folder to narrow the view to, the sound.
const back = document.createElement('button')
const title = document.createElement('h1')
const folders = document.createElement('select')
const sound = document.createElement('button')
folders.hidden = true
document.getElementById('hud')!.append(back, title, folders, sound)

// The sound is off until asked for.
let isSoundOn = false
sound.textContent = 'Sound: off'
sound.onclick = () => {
  isSoundOn = !isSoundOn
  sound.textContent = isSoundOn ? 'Sound: on' : 'Sound: off'
  setSound(isSoundOn)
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
