import './ledger.css'
import { hourAt } from '../model/time'
import { copyText } from './clipboard'
import type { Publish } from '../model/village'

/** What the reader of a ledger can do with a version, as the connected user. */
interface LedgerActions {
  /** The address of a version's page in AYON. */
  pageOf: (publish: Publish) => string
  /** Comment on a version; rejects when AYON refuses. */
  comment: (publish: Publish, text: string) => Promise<void>
  onClose: () => void
  /** The colour the project gives a status, if any: a dot of it before the status, as in AYON. */
  statusColorOf: (status: string) => string | undefined
  /** The thumbnail AYON keeps of a version, if any: asked for once it is picked. */
  thumbnailOf: (publish: Publish) => Promise<ImageBitmap | null>
  /** The colour a version's box is wrapped in: its workshop's. */
  colorOf: (publish: Publish) => string
  /** A version pointed at in the list, or none any more. */
  onPoint: (publish?: Publish) => void
}

/** A tab of the ledger: the versions it keeps, under a name. */
interface Tab {
  label: string
  holds: (publish: Publish) => boolean
}

/** The latest versions are listed, this many at first: the reader asks for the earlier ones, as many again each time. */
const ROWS_AT_A_TIME = 100

// The ledger of a place, a land, a counter or a version: its versions of the day, and for the picked one, a link to AYON and a comment to write.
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

close.textContent = '×'
close.title = 'Close (Esc)'
close.setAttribute('aria-label', close.title)
const help = document.createElement('p')
help.textContent = 'Click a version to open it in AYON or comment on it.'
link.target = '_blank'
link.rel = 'noopener'
text.required = true
send.textContent = 'Send comment'
// The picked version's thumbnail, when AYON has one: above its link.
const thumb = document.createElement('canvas')
thumb.className = 'thumb'
thumb.hidden = true
// Beside the link, a way to copy it: to paste in a chat with the team.
const copy = document.createElement('button')
copy.type = 'button'
copy.textContent = 'Copy link'
copy.onclick = () => {
  // Said under the version copied only: not under another picked meanwhile.
  const copied = picked?.id
  const say = (text: string) => picked?.id === copied && (note.textContent = text)
  copyText(link.href)
    .then(() => say('Link copied.'))
    .catch(() => say('The browser would not copy the link.'))
}
form.append(thumb, link, copy, text, send, note)
// A long ledger can be searched: by the name of a version, its folder or its artist.
const search = document.createElement('input')
search.type = 'search'
search.placeholder = 'Search name, folder, artist, status'
search.setAttribute('aria-label', search.placeholder)
search.oninput = () => {
  listed = ROWS_AT_A_TIME
  fillLedger(filled.title, filled.versions, filled.sorts)
}
/** A ledger longer than this offers the search. */
const SEARCHED_FROM = 8
ledger.append(close, heading, help, search, tabs, rows, form)

let actions: LedgerActions | undefined
let picked: Publish | undefined
/** How many versions the ledger lists now, and what it was last filled with. */
let listed = ROWS_AT_A_TIME
let filled: { title: string; versions: Publish[]; sorts: Tab[] } = { title: '', versions: [], sorts: [] }
/** The versions listed now, in the tab picked: the arrows go through them. */
let shown: Publish[] = []
/** The tab picked, by its label; '' for all the versions. */
let tab = ''

/** Open a ledger, empty until it is filled. */
export function openLedger(forReader: LedgerActions) {
  closeLedger()
  actions = forReader
  ledger.hidden = false
}

/**
 * Write the versions of the ledger, latest first. The picked version stays picked while it is listed.
 * `sorts` are the tabs offered besides all of them: only those that keep some versions show, each with its count.
 */
export function fillLedger(title: string, all: Publish[], sorts: Tab[] = []) {
  heading.textContent = title
  filled = { title, versions: all, sorts }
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
        fillLedger(filled.title, filled.versions, filled.sorts)
      }
      return button
    }),
  )
  search.hidden = all.length <= SEARCHED_FROM
  const query = search.hidden ? '' : search.value.trim().toLowerCase()
  const isFound = (publish: Publish) => !query || [publish.name, publish.folderPath, publish.taskType ?? '', publish.author, publish.status].some((text) => text.toLowerCase().includes(query))
  const versions = all.filter(offered.find(({ label }) => label === tab)!.holds).filter(isFound)
  shown = versions.slice(0, listed)
  // Nothing to click, nothing to explain.
  help.hidden = versions.length === 0
  rows.replaceChildren(...shown.map(rowOf))
  // An empty list says why, rather than nothing.
  if (versions.length === 0) {
    const none = rows.appendChild(document.createElement('li'))
    none.className = 'none'
    none.textContent = query ? `No version matches “${search.value.trim()}”.` : 'No version here.'
  }
  const unlisted = versions.length - listed
  if (unlisted > 0) {
    const rest = rows.appendChild(document.createElement('li'))
    rest.className = 'rest'
    rest.textContent = `… and ${unlisted} earlier version${unlisted === 1 ? '' : 's'}: show ${Math.min(unlisted, ROWS_AT_A_TIME)} more`
    rest.onclick = () => {
      listed += ROWS_AT_A_TIME
      fillLedger(filled.title, filled.versions, filled.sorts)
    }
  }
  // A search that hides the picked version does not unpick it: a comment being written on it is kept.
  pick(all.find((version) => version.id === picked?.id))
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

function rowOf(version: Publish) {
  const row = document.createElement('li')
  row.dataset.id = version.id
  // Its name wears a dot of its workshop's colour, as the version does.
  if (actions) row.style.setProperty('--tint', actions.colorOf(version))
  const status = actions?.statusColorOf(version.status)
  if (status) row.style.setProperty('--status', status)
  row.onclick = () => pick(version)
  row.onpointerenter = () => actions?.onPoint(version)
  // Under its name, where it lies and which workshop made it: a ledger may mix several.
  const where = version.taskType ? `${version.folderPath} · ${version.taskType}` : version.folderPath
  for (const value of [hourAt(version.publishedAt), version.name, version.status, where, version.author]) {
    row.appendChild(document.createElement('span')).textContent = value
  }
  return row
}

/** The link and the comment are about one version: the one picked in the list. */
function pick(version?: Publish) {
  // A comment written for one version must never be sent on another.
  if (version?.id !== picked?.id) text.value = note.textContent = ''
  picked = version
  for (const row of rows.querySelectorAll('li')) row.classList.toggle('picked', !!version && row.dataset.id === version.id)
  form.hidden = !version
  if (!version || !actions) return
  link.href = actions.pageOf(version)
  // Its thumbnail comes when AYON sends it, if this version is still the one picked by then.
  thumb.hidden = true
  actions
    .thumbnailOf(version)
    .then((image) => {
      if (!image || picked?.id !== version.id) return
      ;[thumb.width, thumb.height] = [image.width, image.height]
      thumb.getContext('2d')!.drawImage(image, 0, 0)
      thumb.hidden = false
    })
  link.textContent = `Open ${version.name} in AYON ↗`
  text.placeholder = `A comment on ${version.name}`
}

/** Close the ledger as its reader would, telling whoever opened it. */
export function dismissLedger() {
  actions?.onClose()
  closeLedger()
}
close.onclick = dismissLedger
// The arrows up and down go from one version of the list to the next, as in a game's menu; not while a comment is written.
// '/' goes to the search of an open ledger, as on many a site.
addEventListener('keydown', (event) => {
  if (event.key !== '/' || ledger.hidden || search.hidden || event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return
  event.preventDefault()
  search.focus()
})
addEventListener('keydown', (event) => {
  const isArrow = event.key === 'ArrowUp' || event.key === 'ArrowDown'
  if (ledger.hidden || !shown.length || (!isArrow && event.key !== 'Enter')) return
  // Only from the ledger itself or the game (the map, or a name on it the keyboard opened the ledger from): not from a menu, nor from a button, which Enter presses.
  const from = event.target as Node
  const isFromMap = from instanceof HTMLCanvasElement || (from instanceof Element && from.matches('.label.clickable'))
  if (from !== document.body && !ledger.contains(from) && !isFromMap) return
  if (from instanceof HTMLTextAreaElement || from instanceof HTMLButtonElement || from instanceof HTMLAnchorElement) return
  // In the search, Enter is the search's: only the arrows go through the list from there.
  if (from instanceof HTMLInputElement && !isArrow) return
  // Enter opens the version picked in AYON, as its link does.
  if (!isArrow) {
    if (picked && !form.hidden) link.click()
    return
  }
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
  const [version, comment] = [picked, text.value.trim()]
  if (!version || !actions || !comment) return
  text.disabled = send.disabled = true
  note.textContent = 'Sending…'
  try {
    await actions.comment(version, comment)
    // The reader may have picked another version meanwhile: its form is left alone.
    if (picked?.id === version.id) {
      text.value = ''
      note.textContent = `Comment sent on ${version.name}: “${comment}”`
    }
  } catch (error) {
    if (picked?.id === version.id) note.textContent = `Not sent: ${(error as Error).message}`
  } finally {
    text.disabled = send.disabled = false
  }
}
