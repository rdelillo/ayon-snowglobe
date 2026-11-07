import './hud.css'

const hud = document.getElementById('hud')!
const night = document.getElementById('night')!
/** Even the deepest night leaves the village visible. */
const DARKEST = 0.55

/** Dim the light: 0 is full daylight, 1 is the middle of the night. */
export function setDarkness(darkness: number) {
  night.style.opacity = String(darkness * DARKEST)
}

/** The plaque at the top of the screen: where we are, and the way back if there is one. */
export function showPlaque(title: string, back?: { label: string; onClick: () => void }) {
  hud.replaceChildren()
  if (back) {
    const button = document.createElement('button')
    button.textContent = `‹ ${back.label}`
    button.onclick = back.onClick
    hud.append(button)
  }
  const heading = document.createElement('h1')
  heading.textContent = title
  hud.append(heading)
}
