/** What the sign over a workshop says. */
interface Standing {
  name: string
  /** The colour of the department. */
  color: string
  /** How many presents it made today. */
  made: number
  /** How many of its presents were sent back today. */
  sentBack: number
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

/**
 * Write the sign of a workshop: a dot of its colour, its name, how many presents it made,
 * and in red how many were sent back.
 */
export function writeSign(sign: HTMLElement, { name, color, made, sentBack }: Standing) {
  const [dot, back] = [document.createElement('i'), document.createElement('b')]
  dot.style.background = color
  back.textContent = sentBack ? ` ↩ ${sentBack}` : ''
  writePlate(sign, made ? `${name} · ${made}` : name, made)
  sign.prepend(dot)
  sign.append(back)
}
