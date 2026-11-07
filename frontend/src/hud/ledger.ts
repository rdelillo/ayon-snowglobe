import './ledger.css'
import type { Publish } from '../model/village'

/** What the reader of a ledger can do with a crate, as the connected user. */
export interface LedgerActions {
  /** The address of a crate's page in AYON. */
  pageOf: (publish: Publish) => string
  /** Comment on a crate; rejects when AYON refuses. */
  comment: (publish: Publish, text: string) => Promise<void>
  onClose: () => void
}

/** Older crates are counted in the title, but not listed. */
const MAX_ROWS = 100

// The ledger of a building: its crates of the day, and for the picked one, a link to AYON and a comment to write.
const ledger = document.getElementById('ledger')!
const heading = document.createElement('h2')
const close = document.createElement('button')
const rows = document.createElement('ol')
const form = document.createElement('form')
const link = document.createElement('a')
const text = document.createElement('textarea')
const send = document.createElement('button')
const note = document.createElement('p')

close.textContent = '×'
close.title = 'Close'
link.target = '_blank'
link.rel = 'noopener'
text.required = true
send.textContent = 'Send comment'
form.append(link, text, send, note)
ledger.append(close, heading, rows, form)

let actions: LedgerActions | undefined
let picked: Publish | undefined

/** Open the ledger of a building, empty until it is filled. */
export function openLedger(forReader: LedgerActions) {
  closeLedger()
  actions = forReader
  ledger.hidden = false
}

/** Write the crates of the building, latest first. The picked crate stays picked while it is listed. */
export function fillLedger(title: string, crates: Publish[]) {
  heading.textContent = title
  rows.replaceChildren(...crates.slice(0, MAX_ROWS).map(rowOf))
  pick(crates.find((crate) => crate.id === picked?.id))
}

export function closeLedger() {
  ledger.hidden = true
  rows.replaceChildren()
  pick(undefined)
  actions = undefined
}

function rowOf(crate: Publish) {
  const row = document.createElement('li')
  row.dataset.id = crate.id
  row.onclick = () => pick(crate)
  const time = new Date(crate.publishedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  for (const value of [time, crate.name, crate.status, crate.folderPath, crate.author]) {
    row.appendChild(document.createElement('span')).textContent = value
  }
  return row
}

/** The link and the comment are about one crate: the one picked in the list. */
function pick(crate?: Publish) {
  // A comment written for one crate must never be sent on another.
  if (crate?.id !== picked?.id) text.value = note.textContent = ''
  picked = crate
  for (const row of rows.querySelectorAll('li')) row.classList.toggle('picked', row.dataset.id === crate?.id)
  form.hidden = !crate
  if (!crate || !actions) return
  link.href = actions.pageOf(crate)
  link.textContent = `Open ${crate.name} in AYON ↗`
  text.placeholder = `A comment on ${crate.name}`
}

close.onclick = () => {
  actions?.onClose()
  closeLedger()
}

form.onsubmit = async (event) => {
  event.preventDefault()
  const [crate, comment] = [picked, text.value.trim()]
  if (!crate || !actions || !comment) return
  text.disabled = send.disabled = true
  note.textContent = 'Sending…'
  try {
    await actions.comment(crate, comment)
    // The reader may have picked another crate meanwhile: its form is left alone.
    if (picked?.id === crate.id) {
      text.value = ''
      note.textContent = `Comment sent on ${crate.name}.`
    }
  } catch (error) {
    if (picked?.id === crate.id) note.textContent = `Not sent: ${(error as Error).message}`
  } finally {
    text.disabled = send.disabled = false
  }
}
