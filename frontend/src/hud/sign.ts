import { levelOf, levelProgress } from '../model/village'

/** What the sign over a workshop says. */
export interface Standing {
  name: string
  /** The colour of the department. */
  color: string
  /** How many presents it made today: they earn its level. */
  made: number
  /** How many of its presents were sent back today. */
  sentBack: number
}

/** A level shows as stars, up to this many; beyond, as a number. */
const MOST_STARS = 5

export function stars(level: number): string {
  return level > MOST_STARS ? `★×${level}` : '★'.repeat(level)
}

/**
 * Write the sign of a workshop: a dot of its colour, its name, the stars of its level, how many presents it made,
 * discreetly what was sent back, and under them a bar that fills on the way to the next level.
 */
export function writeSign(sign: HTMLElement, { name, color, made, sentBack }: Standing) {
  const [dot, bar] = [document.createElement('i'), document.createElement('u')]
  dot.style.background = color
  bar.style.width = `${Math.round(levelProgress(made) * 100)}%`
  sign.classList.add('sign')
  sign.replaceChildren(dot, [name, stars(levelOf(made)), made ? `· ${made}` : '', sentBack ? `↩︎${sentBack}` : ''].filter(Boolean).join(' '), bar)
}
