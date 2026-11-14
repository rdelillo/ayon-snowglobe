/** What the sign over a workshop says: little, the rest is told when the workshop is pointed at. */
interface Standing {
  name: string
  /** The colour of the department. */
  color: string
  /** How many presents it made: a workshop that made none is discreet. */
  made: number
  /** Whether someone works there now: a small light glows by its name. */
  isBusy: boolean
}

/** A count of presents, in words: '1 present', '12 presents'. */
export const presents = (count: number) => `${count} present${count === 1 ? '' : 's'}`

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

/** Write the sign of a workshop: a dot of its colour and its name; a light by it while someone works there. */
export function writeSign(sign: HTMLElement, { name, color, made, isBusy }: Standing) {
  const dot = document.createElement('i')
  dot.style.background = color
  writePlate(sign, name, made)
  sign.prepend(dot)
  sign.classList.toggle('busy', isBusy)
  if (isBusy) sign.classList.remove('idle')
}
