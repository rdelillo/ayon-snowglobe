/** What the sign over a workshop says: little, the rest is told when the workshop is pointed at. */
interface Standing {
  name: string
  /** The colour of the department. */
  color: string
  /** How many versions it made: a workshop that made none is discreet. */
  made: number
  /** The number the layer of the map shown counts for it, said after its name: its versions, those sent back, those in review. */
  value: number
  /** Whether someone works there now: a small light glows by its name. */
  isBusy: boolean
  /** How many of its versions were sent back: a red bubble says it, as in a game a building's need does. */
  sentBack: number
  /** Whether AYON told only part of the span: the count is then at least so many. */
  isCut: boolean
}

/** A count of versions, as AYON calls them: '1 version', '12 versions'. */
export const versions = (count: number) => `${count} version${count === 1 ? '' : 's'}`

/**
 * Show this much of the name on a workshop's sign, from 0 to 1: it fades with it. With none of it, the sign is `far`:
 * it keeps only what needs the player (see hud.css).
 */
export function showName(sign: HTMLElement, shown: number) {
  const share = shown.toFixed(2)
  // Written only when it changes: most frames, nothing does.
  if (sign.dataset.shown === share) return
  sign.dataset.shown = share
  sign.style.setProperty('--shown', share)
  sign.classList.toggle('far', share === '0.00')
}

/**
 * Write a small sign over a place: what it says, and the count it stands for.
 * Where plates would cover one another, the larger count shows; a place that counts nothing is discreet.
 */
export function writePlate(sign: HTMLElement, text: string, count: number) {
  sign.classList.add('sign')
  sign.classList.toggle('idle', count === 0)
  sign.dataset.rank = String(count)
  sign.textContent = text
}

/** Write the sign of a workshop: a dot of its colour and its name; a light by it while someone works there; a bubble for what was sent back. */
export function writeSign(sign: HTMLElement, { name, color, made, value, isBusy, sentBack, isCut }: Standing) {
  // Written again only when what it says changes: it is laid out again each time.
  const key = [name, color, made, value, isBusy, sentBack, isCut].join('|')
  if (sign.dataset.key === key) return
  sign.dataset.key = key
  const dot = document.createElement('i')
  dot.style.background = color
  writePlate(sign, name, made)
  sign.prepend(dot)
  // With a layer of the map, the sign also says the number it counts.
  const count = document.createElement('small')
  count.className = 'count'
  count.textContent = ` · ${value}${isCut ? '+' : ''}`
  sign.append(count)
  sign.dataset.value = String(value)
  if (sentBack) {
    const bubble = document.createElement('b')
    bubble.className = 'bubble'
    bubble.textContent = `↩ ${sentBack}`
    bubble.title = 'Retakes'
    sign.append(bubble)
  }
  sign.classList.toggle('busy', isBusy)
  if (isBusy) sign.classList.remove('idle')
}
