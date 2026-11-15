import './ledger.css'
import { hourAt } from '../model/time'
import type { Publish } from '../model/village'

/** What the reader of a ledger can do with a present, as the connected user. */
export interface LedgerActions {
  /** The address of a present's page in AYON. */
  pageOf: (publish: Publish) => string
  /** Comment on a present; rejects when AYON refuses. */
  comment: (publish: Publish, text: string) => Promise<void>
  onClose: () => void
  /** The colour a present is wrapped in: its workshop's. */
  colorOf: (publish: Publish) => string
  /** A present pointed at in the list, or none any more. */
  onPoint: (publish?: Publish) => void
}

/** A tab of the ledger: the presents it keeps, under a name. */
export interface Tab {
  label: string
  holds: (publish: Publish) => boolean
}

/** The latest presents are listed, this many at first: the reader asks for the earlier ones, as many again each time. */
const ROWS_AT_A_TIME = 100

// The ledger of a building: its presents of the day, and for the picked one, a link to AYON and a comment to write.
const ledger = document.getElementById('ledger')!
// For a screen reader, a panel named by its title.
ledger.setAttribute('role', 'dialog')
ledger.setAttribute('aria-labelledby', 'ledger-title')
const heading = document.createElement('h2')
heading.id = 'ledger-title'
const close = document.createElement('button')
const tabs = document.createElement('div')
tabs.className = 'tabs'
const rows = document.createElement('ol')
const form = document.createElement('form')
const link = document.createElement('a')
const text = document.createElement('textarea')
const send = document.createElement('button')
const note = document.createElement('p')

close.textContent = '× Close'
const help = document.createElement('p')
help.textContent = 'Click a version to open it in AYON or comment on it.'
link.target = '_blank'
link.rel = 'noopener'
text.required = true
send.textContent = 'Send comment'
form.append(link, text, send, note)
// A long ledger can be searched: by the name of a version, its folder or its artist.
const search = document.createElement('input')
search.type = 'search'
search.placeholder = 'Find a version, a folder, an artist'
search.setAttribute('aria-label', search.placeholder)
search.oninput = () => {
  listed = ROWS_AT_A_TIME
  fillLedger(filled.title, filled.presents, filled.sorts)
}
/** A ledger longer than this offers the search. */
const SEARCHED_FROM = 8
ledger.append(close, heading, help, search, tabs, rows, form)

let actions: LedgerActions | undefined
let picked: Publish | undefined
/** How many presents the ledger lists now, and what it was last filled with. */
let listed = ROWS_AT_A_TIME
let filled: { title: string; presents: Publish[]; sorts: Tab[] } = { title: '', presents: [], sorts: [] }
/** The presents listed now, in the tab picked: the arrows go through them. */
let shown: Publish[] = []
/** The tab picked, by its label; '' for all the presents. */
let tab = ''

/** Open the ledger of a building, empty until it is filled. */
export function openLedger(forReader: LedgerActions) {
  closeLedger()
  actions = forReader
  ledger.hidden = false
}

/**
 * Write the presents of the building, latest first. The picked present stays picked while it is listed.
 * `sorts` are the tabs offered besides all of them: only those that keep some presents show, each with its count.
 */
export function fillLedger(title: string, all: Publish[], sorts: Tab[] = []) {
  heading.textContent = title
  filled = { title, presents: all, sorts }
  const offered = [{ label: 'All', holds: () => true }, ...sorts.filter(({ holds }) => all.some(holds))]
  // A tab that keeps nothing any more gives way to all of them.
  if (!offered.some(({ label }) => label === tab)) tab = 'All'
  tabs.hidden = offered.length === 1
  tabs.replaceChildren(
    ...offered.map(({ label, holds }) => {
      const button = document.createElement('button')
      button.textContent = `${label} ${all.filter(holds).length}`
      button.setAttribute('aria-pressed', String(label === tab))
      button.onclick = () => {
        tab = label
        listed = ROWS_AT_A_TIME
        fillLedger(filled.title, filled.presents, filled.sorts)
      }
      return button
    }),
  )
  search.hidden = all.length <= SEARCHED_FROM
  const query = search.hidden ? '' : search.value.trim().toLowerCase()
  const isFound = (publish: Publish) => !query || [publish.name, publish.folderPath, publish.author].some((text) => text.toLowerCase().includes(query))
  const presents = all.filter(offered.find(({ label }) => label === tab)!.holds).filter(isFound)
  shown = presents.slice(0, listed)
  // Nothing to click, nothing to explain.
  help.hidden = presents.length === 0
  rows.replaceChildren(...presents.slice(0, listed).map(rowOf))
  const unlisted = presents.length - listed
  if (unlisted > 0) {
    const rest = rows.appendChild(document.createElement('li'))
    rest.className = 'rest'
    rest.textContent = `… and ${unlisted} earlier version${unlisted === 1 ? '' : 's'}: show ${Math.min(unlisted, ROWS_AT_A_TIME)} more`
    rest.onclick = () => {
      listed += ROWS_AT_A_TIME
      fillLedger(filled.title, filled.presents, filled.sorts)
    }
  }
  pick(presents.find((present) => present.id === picked?.id))
}

export function closeLedger() {
  actions?.onPoint()
  search.value = ''
  shown = []
  tab = 'All'
  ledger.hidden = true
  listed = ROWS_AT_A_TIME
  rows.replaceChildren()
  pick(undefined)
  actions = undefined
}

function rowOf(present: Publish) {
  const row = document.createElement('li')
  row.dataset.id = present.id
  // Its name wears a dot of its workshop's colour, as the present does.
  if (actions) row.style.setProperty('--tint', actions.colorOf(present))
  row.onclick = () => pick(present)
  row.onpointerenter = () => actions?.onPoint(present)
  for (const value of [hourAt(present.publishedAt), present.name, present.status, present.folderPath, present.author]) {
    row.appendChild(document.createElement('span')).textContent = value
  }
  return row
}

/** The link and the comment are about one present: the one picked in the list. */
function pick(present?: Publish) {
  // A comment written for one present must never be sent on another.
  if (present?.id !== picked?.id) text.value = note.textContent = ''
  picked = present
  for (const row of rows.querySelectorAll('li')) row.classList.toggle('picked', !!present && row.dataset.id === present.id)
  form.hidden = !present
  if (!present || !actions) return
  link.href = actions.pageOf(present)
  link.textContent = `Open ${present.name} in AYON ↗`
  text.placeholder = `A comment on ${present.name}`
}

/** Close the ledger as its reader would, telling whoever opened it. */
export function dismissLedger() {
  actions?.onClose()
  closeLedger()
}
close.onclick = dismissLedger
// The arrows up and down go from one present of the list to the next, as in a game's menu; not while a comment is written.
addEventListener('keydown', (event) => {
  if (ledger.hidden || !shown.length || (event.key !== 'ArrowUp' && event.key !== 'ArrowDown')) return
  // Only from the ledger itself or the game: not from a menu.
  const from = event.target as Node
  if (from !== document.body && !ledger.contains(from) && !(from instanceof HTMLCanvasElement)) return
  if (from instanceof HTMLTextAreaElement) return
  event.preventDefault()
  const at = shown.findIndex(({ id }) => id === picked?.id)
  const next = shown[Math.min(shown.length - 1, Math.max(0, at < 0 ? 0 : at + (event.key === 'ArrowDown' ? 1 : -1)))]
  pick(next)
  actions?.onPoint(next)
  // The list scrolls to it, and nothing else: the page AYON shows the village in stays where it is.
  const row = rows.querySelector<HTMLElement>(`li[data-id="${CSS.escape(next.id)}"]`)
  if (row && row.offsetTop < rows.scrollTop) rows.scrollTop = row.offsetTop
  else if (row && row.offsetTop + row.offsetHeight > rows.scrollTop + rows.clientHeight) rows.scrollTop = row.offsetTop + row.offsetHeight - rows.clientHeight
})
rows.onpointerleave = () => actions?.onPoint()

form.onsubmit = async (event) => {
  event.preventDefault()
  const [present, comment] = [picked, text.value.trim()]
  if (!present || !actions || !comment) return
  text.disabled = send.disabled = true
  note.textContent = 'Sending…'
  try {
    await actions.comment(present, comment)
    // The reader may have picked another present meanwhile: its form is left alone.
    if (picked?.id === present.id) {
      text.value = ''
      note.textContent = `Comment sent on ${present.name}.`
    }
  } catch (error) {
    if (picked?.id === present.id) note.textContent = `Not sent: ${(error as Error).message}`
  } finally {
    text.disabled = send.disabled = false
  }
}
