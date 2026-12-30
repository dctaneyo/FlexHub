// "N" asks for a new line from any screen; the notes may not be on screen yet when asked.
let wanted = false
const listeners = new Set<() => void>()

export function askForNoteLine(): void {
  wanted = true
  for (const listener of listeners) listener()
}

/** Calls back when a new line is asked for, including a request made just before. */
export function onNoteLineWanted(listener: () => void): () => void {
  const take = () => {
    if (!wanted) return
    wanted = false
    listener()
  }
  listeners.add(take)
  take()
  return () => listeners.delete(take)
}
