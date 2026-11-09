import './ledger.css'
import type { Publish } from '../model/village'

/** What the reader of a ledger can do with a present, as the connected user. */
export interface LedgerActions {
  /** The address of a present's page in AYON. */
  pageOf: (publish: Publish) => string
  /** Comment on a present; rejects when AYON refuses. */
  comment: (publish: Publish, text: string) => Promise<void>
  onClose: () => void
}

/** Older presents are counted in the title, but not listed. */
const MAX_ROWS = 100

// The ledger of a building: its presents of the day, and for the picked one, a link to AYON and a comment to write.
const ledger = document.getElementById('ledger')!
const heading = document.createElement('h2')
const close = document.createElement('button')
const rows = document.createElement('ol')
const form = document.createElement('form')
const link = document.createElement('a')
const text = document.createElement('textarea')
const send = document.createElement('button')
const note = document.createElement('p')

close.textContent = '× Close'
const help = document.createElement('p')
help.textContent = 'Click a present to open it in AYON or comment on it.'
link.target = '_blank'
link.rel = 'noopener'
text.required = true
send.textContent = 'Send comment'
form.append(link, text, send, note)
ledger.append(close, heading, help, rows, form)

let actions: LedgerActions | undefined
let picked: Publish | undefined

/** Open the ledger of a building, empty until it is filled. */
export function openLedger(forReader: LedgerActions) {
  closeLedger()
  actions = forReader
  ledger.hidden = false
}

/** Write the presents of the building, latest first. The picked present stays picked while it is listed. */
export function fillLedger(title: string, presents: Publish[]) {
  heading.textContent = title
  rows.replaceChildren(...presents.slice(0, MAX_ROWS).map(rowOf))
  const unlisted = presents.length - MAX_ROWS
  if (unlisted > 0) {
    const rest = rows.appendChild(document.createElement('li'))
    rest.className = 'rest'
    rest.textContent = `… and ${unlisted} earlier present${unlisted === 1 ? '' : 's'} not listed`
  }
  pick(presents.find((present) => present.id === picked?.id))
}

export function closeLedger() {
  ledger.hidden = true
  rows.replaceChildren()
  pick(undefined)
  actions = undefined
}

function rowOf(present: Publish) {
  const row = document.createElement('li')
  row.dataset.id = present.id
  row.onclick = () => pick(present)
  const time = new Date(present.publishedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  for (const value of [time, present.name, present.status, present.folderPath, present.author]) {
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
