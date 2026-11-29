import './ledger.css'
import { hourAt } from '../model/time'
import type { Publish } from '../model/snowglobe'
import type { VersionDetails } from '../ayon/api'

/** What the reader of a ledger can do with a version, as the connected user. */
interface LedgerActions {
  /** The address of a version's page in AYON. */
  pageOf: (publish: Publish) => string
  /** A picture of the place the ledger is of, at its head: a version picked shows its own thumbnail there, when AYON has one. */
  picture: HTMLCanvasElement
  /** Comment on a version; rejects when AYON refuses. */
  /** Sends a comment on a version; none when the page only reads, as from viewer.py. */
  comment?: (publish: Publish, text: string) => Promise<void>
  onClose: () => void
  /** The colour the project gives a status, if any: a dot of it before the status, as in AYON. */
  statusColorOf: (status: string) => string | undefined
  /** What AYON knows of a version beyond its row: asked for once it is picked. */
  detailsOf: (publish: Publish) => Promise<VersionDetails | null>
  /** The thumbnail AYON keeps of a version, if any: asked for once it is picked. */
  thumbnailOf: (publish: Publish) => Promise<ImageBitmap | null>
  /** The colour a version's box is wrapped in: its workshop's. */
  colorOf: (publish: Publish) => string
  /** A version pointed at in the list, or none any more. */
  onPoint: (publish?: Publish) => void
}

/** The overview of a place, the first thing its ledger shows: a few counts, the run of its versions, a word or two. */
export interface Overview {
  name: string
  /** The stretch of time shown, and the folders in view: 'Last 7 days · /sq01'. */
  period: string
  tiles: { value: string; label: string; tone?: 'gold' | 'red' }[]
  /** How many versions each hour, or each day, of the stretch shown: the bars of a small chart, named at its ends. None when unknown. */
  bars?: { values: number[]; from: string; to: string; label: string }
  lines: string[]
  /** Whether AYON told only part of the span: every count is then at least so many. */
  isAtLeast: boolean
}

/** A tab of the ledger: the versions it keeps, under a name. */
interface Tab {
  label: string
  holds: (publish: Publish) => boolean
}

/** The latest versions are listed, this many at first: the reader asks for the earlier ones, as many again each time. */
const ROWS_AT_A_TIME = 100
/** The picture at the head of the ledger is this many pixels wide, and this many times wider than high. */
const [PICTURE_WIDTH, PICTURE_SHAPE] = [640, 2.4]

// The ledger of a place, a counter or a version: a picture at its head, the overview of a place, its versions, and a comment to write on the one picked.
const ledger = document.getElementById('ledger')!
// For a screen reader, a panel named by its title.
ledger.setAttribute('role', 'dialog')
// It can take the keyboard itself, without being a stop of the Tab key.
ledger.tabIndex = -1
ledger.setAttribute('aria-labelledby', 'ledger-title')
const heading = document.createElement('h2')
heading.id = 'ledger-title'
const close = document.createElement('button')
// A place's ledger opens on its overview; its versions are a click away. Only one of the two shows.
const views = document.createElement('div')
views.className = 'views'
const [toOverview, toVersions] = [document.createElement('button'), document.createElement('button')]
toOverview.textContent = 'Overview'
views.append(toOverview, toVersions)
const overview = document.createElement('div')
overview.className = 'overview'
const listing = document.createElement('div')
listing.className = 'listing'
const tabs = document.createElement('div')
tabs.className = 'tabs'
const rows = document.createElement('ol')
const form = document.createElement('form')
const text = document.createElement('textarea')
const send = document.createElement('button')
const note = document.createElement('p')

// The picture of the place, or of the version picked.
const picture = document.createElement('canvas')
picture.className = 'picture'
/** The thumbnail of a version picked is asked for once the choice rests this long. */
const THUMBNAIL_AFTER_MS = 250
let thumbnailDue = 0
/** The picture of the place the ledger is open on. */
let place: HTMLCanvasElement | undefined
/** Draw a picture at the head of the ledger, cut to its shape. */
function showPicture(image: CanvasImageSource & { width: number; height: number }) {
  const [width, height] = [image.width, image.height]
  ;[picture.width, picture.height] = [PICTURE_WIDTH, Math.round(PICTURE_WIDTH / PICTURE_SHAPE)]
  // The middle of the picture, as wide as it can be in that shape.
  const [cutWidth, cutHeight] = [Math.min(width, height * PICTURE_SHAPE), Math.min(width, height * PICTURE_SHAPE) / PICTURE_SHAPE]
  picture.getContext('2d')!.drawImage(image, (width - cutWidth) / 2, (height - cutHeight) / 2, cutWidth, cutHeight, 0, 0, picture.width, picture.height)
}
close.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>'
close.title = 'Close (Esc)'
close.setAttribute('aria-label', close.title)
const help = document.createElement('p')
help.textContent = 'Click a version to comment on it; ↗ opens it in AYON.'
text.required = true
send.textContent = 'Send comment'
form.append(text, send, note)
// What the version picked is: its product and kind, where and by whom, its files; above the comment to write on it.
const about = document.createElement('dl')
about.className = 'about'
about.hidden = true
// A long ledger can be searched: by the name of a version, its folder or its artist.
const search = document.createElement('input')
search.type = 'search'
search.placeholder = 'Search name, folder, artist, status'
search.setAttribute('aria-label', search.placeholder)
search.oninput = () => {
  listed = ROWS_AT_A_TIME
  refill()
}
/** A ledger longer than this offers the search. */
const SEARCHED_FROM = 8
listing.append(heading, help, search, tabs, rows, about, form)
ledger.append(picture, close, views, overview, listing)

let actions: LedgerActions | undefined
let picked: Publish | undefined
/** How many versions the ledger lists now, and what it was last filled with. */
let listed = ROWS_AT_A_TIME
let filled: { title: string; versions: Publish[]; sorts: Tab[]; overview?: Overview } = { title: '', versions: [], sorts: [] }
/** The versions listed now, in the tab picked: the arrows go through them. */
let shown: Publish[] = []
/** The tab picked, by its label; '' for all the versions. */
let tab = ''
/** Whether the overview shows, rather than the versions. */
let isOverview = true
toOverview.onclick = () => showView(true)
toVersions.onclick = () => showView(false)
function showView(isShown: boolean) {
  isOverview = isShown
  refill()
}
/** Fill the ledger again with what it holds, as after a click on a tab or a search: its overview kept. */
const refill = () => fillLedger(filled.title, filled.versions, filled.sorts, filled.overview)

/** Open a ledger, empty until it is filled. */
/** What had the keyboard when the ledger opened: it gets it back when the ledger is closed. */
let opener: HTMLElement | undefined

export function openLedger(forReader: LedgerActions) {
  closeLedger()
  // Opened from the keyboard (a name on the map, a line of news), the keyboard goes into the ledger.
  const from = document.activeElement
  opener = from instanceof HTMLElement && from !== document.body ? from : undefined
  isOverview = true
  actions = forReader
  place = forReader.picture
  showPicture(place)
  ledger.hidden = false
  if (opener && opener.matches(':focus-visible')) ledger.focus()
}

/**
 * Write the versions of the ledger, latest first. The picked version stays picked while it is listed.
 * `sorts` are the tabs offered besides all of them: only those that keep some versions show, each with its count.
 */
export function fillLedger(title: string, all: Publish[], sorts: Tab[] = [], about?: Overview) {
  heading.textContent = title
  filled = { title, versions: all, sorts, overview: about }
  // Without an overview, as for a single version, the ledger is its list.
  views.hidden = !about
  const isShown = !!about && isOverview
  overview.hidden = !isShown
  listing.hidden = isShown
  toVersions.textContent = `Versions · ${all.length}${about?.isAtLeast ? '+' : ''}`
  toOverview.setAttribute('aria-pressed', String(isShown))
  toVersions.setAttribute('aria-pressed', String(!isShown))
  if (about) showOverview(about)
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
        refill()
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
      refill()
    }
  }
  // A search that hides the picked version does not unpick it: a comment being written on it is kept. A ledger of one
  // version, as opened from its box or its news, has it picked at once: what it is shows straight away.
  pick(all.find((version) => version.id === picked?.id) ?? (all.length === 1 ? all[0] : undefined))
}

/** Draw the overview of a place: its name, its counts as tiles, a chart of its versions if known, a few lines. */
function showOverview({ name, period, tiles, bars, lines }: Overview) {
  const element = (tag: string, className: string, textContent = '') => Object.assign(document.createElement(tag), { className, textContent })
  const tileRow = element('div', 'tiles')
  tileRow.append(
    ...tiles.map(({ value, label, tone }) => {
      const tile = element('div', `tile ${tone ?? ''}`)
      tile.append(element('b', '', value), element('small', '', label))
      return tile
    }),
  )
  const chart: HTMLElement[] = []
  if (bars) {
    const most = Math.max(1, ...bars.values)
    const strip = element('div', 'chart')
    strip.setAttribute('role', 'img')
    strip.setAttribute('aria-label', `${bars.label}, from ${bars.from} to ${bars.to}: ${bars.values.join(', ')}`)
    strip.append(
      ...bars.values.map((value) => {
        const bar = element('i', '')
        bar.style.height = `${(100 * value) / most}%`
        bar.title = String(value)
        return bar
      }),
    )
    const ends = element('div', 'ends')
    ends.append(element('span', '', bars.from), element('span', '', bars.label), element('span', '', bars.to))
    chart.push(strip, ends)
  }
  overview.replaceChildren(element('h2', '', name), element('p', 'period', period), tileRow, ...chart, ...lines.map((line) => element('p', 'line', line)))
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
  // Right after its name, a way to open it in AYON.
  if (actions) {
    const open = Object.assign(document.createElement('a'), { className: 'open', href: actions.pageOf(version), target: '_blank', rel: 'noopener', textContent: '↗', title: 'Open in AYON' })
    open.setAttribute('aria-label', open.title)
    // Opening it picks nothing.
    open.onclick = (event) => event.stopPropagation()
    row.children[1].append(open)
  }
  return row
}

/** The picture and the comment are about one version: the one picked in the list. */
function pick(version?: Publish) {
  // A comment written for one version must never be sent on another.
  if (version?.id !== picked?.id) text.value = note.textContent = ''
  const isAnother = version?.id !== picked?.id
  picked = version
  for (const row of rows.querySelectorAll('li')) row.classList.toggle('picked', !!version && row.dataset.id === version.id)
  form.hidden = !version || !actions?.comment
  if (!version) about.hidden = true
  if (!isAnother) return
  // The head of the ledger shows the place again, until the thumbnail of the version picked comes, if AYON has one.
  if (place) showPicture(place)
  if (!version || !actions) return
  // Asked once the choice rests a moment: the arrows held down through a list ask AYON for nothing on the way.
  clearTimeout(thumbnailDue)
  const { thumbnailOf } = actions
  thumbnailDue = window.setTimeout(() => thumbnailOf(version).then((image) => image && picked?.id === version.id && showPicture(image)), THUMBNAIL_AFTER_MS)
  text.placeholder = `A comment on ${version.name}`
  describe(version)
}

/** Say what a version is: what the snow globe knows at once, then what AYON adds once asked. */
function describe(version: Publish, details?: VersionDetails | null) {
  const when = new Date(version.publishedAt).toLocaleString('en', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
  const facts: [string, string | undefined][] = [
    ['What', details ? `${details.productType} · ${details.product}` : version.name],
    ['Where', `${version.folderPath || '/'} · ${version.taskType ?? 'no task'}`],
    ['By', `${version.author} · ${when}${version.machine ? ` · ${version.machine}` : ''}`],
    ['Status', version.status],
    ['Made from', version.inputs.length ? version.inputs.join(', ') : undefined],
    ['Frames', details?.frames && `${details.frames}${details.fps ? ` @ ${details.fps} fps` : ''}`],
    ['Size', details?.resolution],
    ['Files', details ? details.representations.join(', ') || 'none' : '…'],
    ['Note', details?.comment],
  ]
  about.replaceChildren(
    ...facts.flatMap(([term, value]) => {
      if (!value) return []
      const [dt, dd] = [document.createElement('dt'), document.createElement('dd')]
      ;[dt.textContent, dd.textContent] = [term, value]
      return [dt, dd]
    }),
  )
  about.hidden = false
  if (details !== undefined || !actions) return
  // Asked once the choice rests, as the thumbnail is.
  window.setTimeout(() => {
    if (picked?.id !== version.id) return
    actions?.detailsOf(version).then((found) => picked?.id === version.id && describe(version, found), () => picked?.id === version.id && describe(version, null))
  }, THUMBNAIL_AFTER_MS)
}

/** Close the ledger as its reader would, telling whoever opened it. */
export function dismissLedger() {
  actions?.onClose()
  const [back, hadKeyboard] = [opener, ledger.contains(document.activeElement)]
  closeLedger()
  // The keyboard goes back where it was, if that is still on the page.
  if (back?.isConnected && hadKeyboard) back.focus()
}
close.onclick = dismissLedger
// The arrows up and down go from one version of the list to the next, as in a game's menu; not while a comment is written.
// '/' goes to the search of an open ledger, as on many a site.
addEventListener('keydown', (event) => {
  if (event.key !== '/' || ledger.hidden || listing.hidden || search.hidden || event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return
  event.preventDefault()
  search.focus()
})
addEventListener('keydown', (event) => {
  const isArrow = event.key === 'ArrowUp' || event.key === 'ArrowDown'
  // On the overview, the keys go through nothing: the versions are behind their tab.
  if (ledger.hidden || listing.hidden || !shown.length || (!isArrow && event.key !== 'Enter')) return
  // Only from the ledger itself or the game (the map, or a name on it the keyboard opened the ledger from): not from a menu, nor from a button, which Enter presses.
  const from = event.target as Node
  const isFromMap = from instanceof HTMLCanvasElement || (from instanceof Element && from.matches('.label.clickable'))
  if (from !== document.body && !ledger.contains(from) && !isFromMap) return
  if (from instanceof HTMLTextAreaElement || from instanceof HTMLButtonElement || from instanceof HTMLAnchorElement) return
  // In the search, Enter is the search's: only the arrows go through the list from there.
  if (from instanceof HTMLInputElement && !isArrow) return
  // Enter opens the version picked in AYON, as the arrow beside its name does.
  if (!isArrow) {
    if (picked && actions) window.open(actions.pageOf(picked), '_blank', 'noopener')
    return
  }
  event.preventDefault()
  const at = shown.findIndex(({ id }) => id === picked?.id)
  const next = shown[Math.min(shown.length - 1, Math.max(0, at < 0 ? 0 : at + (event.key === 'ArrowDown' ? 1 : -1)))]
  pick(next)
  actions?.onPoint(next)
  // The list scrolls to it, and nothing else: the page AYON shows the snow globe in stays where it is.
  const row = rows.querySelector<HTMLElement>(`li[data-id="${CSS.escape(next.id)}"]`)
  if (row && row.offsetTop < rows.scrollTop) rows.scrollTop = row.offsetTop
  else if (row && row.offsetTop + row.offsetHeight > rows.scrollTop + rows.clientHeight) rows.scrollTop = row.offsetTop + row.offsetHeight - rows.clientHeight
})
rows.onpointerleave = () => actions?.onPoint()

form.onsubmit = async (event) => {
  event.preventDefault()
  const [version, comment] = [picked, text.value.trim()]
  if (!version || !actions?.comment || !comment) return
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
