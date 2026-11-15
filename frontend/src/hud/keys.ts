/** Whether a key goes into a field being written in, where it is the field's and not the game's. */
export const isTyping = (event: KeyboardEvent) => event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement

/** Whether a key comes with Ctrl, Cmd or Alt: a shortcut of the browser or the system, not the game's. */
export const isModified = (event: KeyboardEvent) => event.ctrlKey || event.metaKey || event.altKey
