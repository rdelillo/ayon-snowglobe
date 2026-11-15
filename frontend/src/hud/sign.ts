/** What the sign over a workshop says: little, the rest is told when the workshop is pointed at. */
interface Standing {
  name: string
  /** The colour of the department. */
  color: string
  /** How many versions it made: a workshop that made none is discreet. */
  made: number
  /** Whether someone works there now: a small light glows by its name. */
  isBusy: boolean
  /** How many of its versions were sent back: a red bubble says it, as in a game a building's need does. */
  sentBack: number
  /** How many days the span shown counts: the heat, as the size of the workshop, is by what a day holds. */
  days: number
  /** Whether AYON told only part of the span: the count is then at least so many. */
  isCut: boolean
}

import { lotsFor } from '../model/growth'

/** A count of versions, as AYON calls them: '1 version', '12 versions'. */
export const versions = (count: number) => `${count} version${count === 1 ? '' : 's'}`

/**
 * Write a wooden plate over a place: what it says, and the count it stands for.
 * Where plates would cover one another, the larger count shows; a place that counts nothing is discreet.
 */
export function writePlate(sign: HTMLElement, text: string, count: number) {
  sign.classList.add('sign')
  sign.classList.toggle('idle', count === 0)
  sign.dataset.rank = String(count)
  sign.textContent = text
}

/** Write the sign of a workshop: a dot of its colour and its name; a light by it while someone works there; a bubble for what was sent back. */
export function writeSign(sign: HTMLElement, { name, color, made, isBusy, sentBack, days, isCut }: Standing) {
  const dot = document.createElement('i')
  dot.style.background = color
  writePlate(sign, name, made)
  sign.prepend(dot)
  // In the info view, the sign also says how many versions, on a colour as warm as the workshop was busy.
  const count = document.createElement('small')
  count.className = 'count'
  count.textContent = ` · ${made}${isCut ? '+' : ''}`
  sign.append(count)
  sign.dataset.heat = String(made ? lotsFor(made, days) : 0)
  if (sentBack) {
    const bubble = document.createElement('b')
    bubble.className = 'bubble'
    bubble.textContent = `↩ ${sentBack}`
    sign.append(bubble)
  }
  sign.classList.toggle('busy', isBusy)
  if (isBusy) sign.classList.remove('idle')
}
