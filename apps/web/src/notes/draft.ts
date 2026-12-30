import type { NoteKind } from './model'

/** The chips tapped by hand. A field left out is still read from the words; null means "none". */
export interface Picks {
  personId?: string | null
  kind?: NoteKind | null
  isTask?: boolean
  pinned?: boolean
}
export interface Draft {
  text: string
  picks: Picks
}

export const EMPTY_DRAFT: Draft = { text: '', picks: {} }

const KEY = 'flexhub.noteDraft'

/** The note being written, kept while you look at another screen or the app reloads. */
export function readDraft(): Draft {
  try {
    const saved = JSON.parse(sessionStorage.getItem(KEY) ?? 'null')
    if (saved && typeof saved.text === 'string')
      return { text: saved.text, picks: typeof saved.picks === 'object' ? saved.picks : {} }
  } catch {
    // Nothing kept, or it cannot be read: start blank.
  }
  return EMPTY_DRAFT
}

export function writeDraft(draft: Draft): void {
  try {
    if (draft.text === '' && Object.keys(draft.picks).length === 0) sessionStorage.removeItem(KEY)
    else sessionStorage.setItem(KEY, JSON.stringify(draft))
  } catch {
    // Not kept: the note still saves as usual.
  }
}

// "N" asks for the note line from any screen; it may not be on screen yet when asked.
let wanted = false
const listeners = new Set<() => void>()

export function askForNoteLine(): void {
  wanted = true
  for (const listener of listeners) listener()
}

/** Calls back when the note line is asked for, including a request made just before. */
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
