/**
 * Copy a text to the clipboard, to paste in a chat. Inside AYON's frame the clipboard may be refused:
 * the older way, through a selection, then. Rejects when neither works.
 */
export function copyText(text: string): Promise<void> {
  return navigator.clipboard.writeText(text).catch(() => {
    const holder = Object.assign(document.createElement('textarea'), { value: text })
    document.body.append(holder)
    holder.select()
    const isCopied = document.execCommand('copy')
    holder.remove()
    if (!isCopied) throw new Error('The browser would not copy.')
  })
}
