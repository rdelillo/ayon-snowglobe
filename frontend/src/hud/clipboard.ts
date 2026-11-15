/**
 * Copy a text to the clipboard, to paste in a chat. Over plain HTTP there is no clipboard to ask, and inside AYON's
 * frame it may be refused: the older way, through a selection, then. Rejects when neither works.
 */
export function copyText(text: string): Promise<void> {
  return Promise.resolve()
    .then(() => navigator.clipboard.writeText(text))
    .catch(() => {
      // Out of sight and out of the page's flow: selecting it neither shows nor scrolls anything.
      const holder = Object.assign(document.createElement('textarea'), { value: text, readOnly: true })
      Object.assign(holder.style, { position: 'fixed', top: '0', left: '0', opacity: '0' })
      document.body.append(holder)
      holder.select()
      const isCopied = document.execCommand('copy')
      holder.remove()
      if (!isCopied) throw new Error('The browser would not copy.')
    })
}
