import type { Sitting } from '../model/sessions'

/** What the sign over a workshop says. */
interface Standing {
  name: string
  /** The colour of the department. */
  color: string
  /** How many presents it made today. */
  made: number
  /** How many of its presents were sent back today. */
  sentBack: number
  /** Who works there now, in which application. */
  sessions?: Sitting[]
}

/** The colour of each application's badge; the others get a neutral one. */
const APP_COLORS: Record<string, string> = {
  Maya: '#37a5cc',
  Nuke: '#f2c230',
  Houdini: '#ff7a1a',
  Blender: '#ea7600',
  Substance: '#e8434d',
  Hiero: '#8a6cff',
  Photoshop: '#31a8ff',
}
/** A sign shows this many sessions, and how many more there are. */
const MOST_BADGES = 2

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
export function writeSign(sign: HTMLElement, { name, color, made, sentBack, sessions = [] }: Standing) {
  const [dot, back] = [document.createElement('i'), document.createElement('b')]
  dot.style.background = color
  back.textContent = sentBack ? ` ↩ ${sentBack}` : ''
  writePlate(sign, made ? `${name} · ${made}` : name, made)
  sign.prepend(dot)
  sign.append(back)
  // Under the name, a badge per artist at work there, in the application they work in: a workshop at work is never discreet.
  if (!sessions.length) return
  sign.classList.remove('idle')
  const badges = document.createElement('span')
  badges.className = 'badges'
  for (const { app, author } of sessions.slice(0, MOST_BADGES)) {
    const badge = document.createElement('em')
    badge.style.setProperty('--app', APP_COLORS[app] ?? '#b9a88a')
    badge.textContent = `${app} · ${author}`
    badges.append(badge)
  }
  if (sessions.length > MOST_BADGES) badges.append(` +${sessions.length - MOST_BADGES}`)
  sign.append(badges)
}
