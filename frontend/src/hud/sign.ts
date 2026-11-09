/** What the sign over a workshop says. */
export interface Standing {
  name: string
  /** The colour of the department. */
  color: string
  level: number
  /** How far it is on the way to the next level, from 0 to 1. */
  progress: number
  /** How many of its presents were sent back today. */
  sentBack: number
}

/** A level shows as stars, up to this many; beyond, as a number. */
const MOST_STARS = 5

export function stars(level: number): string {
  return level > MOST_STARS ? `★×${level}` : '★'.repeat(level)
}

/**
 * Write the sign of a workshop: a dot of its colour, its name, the stars of its level,
 * discreetly what was sent back, and under them a bar that fills on the way to the next level.
 */
export function writeSign(sign: HTMLElement, { name, color, level, progress, sentBack }: Standing) {
  const [dot, bar] = [document.createElement('i'), document.createElement('u')]
  dot.style.background = color
  bar.style.width = `${Math.round(progress * 100)}%`
  sign.classList.add('sign')
  sign.replaceChildren(dot, [name, stars(level), sentBack ? `↩︎${sentBack}` : ''].filter(Boolean).join(' '), bar)
}
