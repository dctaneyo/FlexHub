import type { StoredRow } from '../sync/db'

export type NoteKind = 'recognition' | 'coaching' | 'training'
export interface Note {
  id: string
  dayId: string
  /** The date of the day it was written, or null if that day has not synced here yet. */
  date: string | null
  body: string
  kind: NoteKind | null
  personId: string | null
  pinned: boolean
  isTask: boolean
  /** When it was marked done, in epoch milliseconds. */
  doneAt: number | null
  createdAt: number
}

export const KIND_LABEL: Record<NoteKind, string> = {
  recognition: 'Recognition',
  coaching: 'Coaching',
  training: 'Training',
}

export function readNotes(rows: readonly StoredRow[], days: readonly StoredRow[]): Note[] {
  const dates = new Map(days.map((d) => [d.id, String(d.fields.date ?? '') || null]))
  return rows.map((r) => ({
    id: r.id,
    dayId: String(r.fields.dayId),
    date: dates.get(String(r.fields.dayId)) ?? null,
    body: String(r.fields.body ?? ''),
    kind: (r.fields.kind as NoteKind | null) ?? null,
    personId: (r.fields.personId as string | null) ?? null,
    pinned: r.fields.pinned === true,
    isTask: r.fields.isTask === true,
    doneAt: r.fields.doneAt == null ? null : Number(r.fields.doneAt),
    createdAt: Number(r.fields.createdAt ?? 0),
  }))
}

export interface DayNotes {
  /** Pinned notes and open tasks from earlier days, so nothing is forgotten when the day turns. */
  carried: Note[]
  /** Everything written on this day. */
  today: Note[]
}

/**
 * What to show on a day. Earlier days' pinned notes and unfinished tasks come forward; finished
 * tasks and unpinned notes stay with the day they were written. Pinned first, then oldest first
 * for what carries over (the oldest open task is the most overdue) and newest first for today.
 */
export function notesForDay(notes: readonly Note[], dayId: string | null, date: string): DayNotes {
  if (!dayId) return { carried: [], today: [] }
  const pinnedFirst = (a: Note, b: Note) => Number(b.pinned) - Number(a.pinned)
  const carried = notes
    .filter(
      (n) =>
        n.dayId !== dayId &&
        n.date !== null &&
        n.date < date &&
        (n.pinned || (n.isTask && n.doneAt === null)),
    )
    .sort((a, b) => pinnedFirst(a, b) || a.createdAt - b.createdAt)
  const today = notes
    .filter((n) => n.dayId === dayId)
    .sort((a, b) => pinnedFirst(a, b) || b.createdAt - a.createdAt)
  return { carried, today }
}
