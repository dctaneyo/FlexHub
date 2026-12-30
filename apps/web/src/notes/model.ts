import type { StoredRow } from '../sync/db'

export type NoteKind = 'recognition' | 'coaching' | 'training'
export interface Note {
  id: string
  dayId: string
  /** The date of the day it was written, or null if that day has not synced here yet. */
  date: string | null
  body: string
  kind: NoteKind | null
  /** Everyone it is about. */
  people: string[]
  /** How far it is indented under the line above, 0 to MAX_DEPTH. */
  depth: number
  /** Where it sits on its day: smaller is higher up. */
  position: number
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

export const MAX_DEPTH = 3

/** Room left between lines written one after another, so one can be put between them. */
export const POSITION_STEP = 1000

function peopleOf(fields: Record<string, unknown>): string[] {
  if (Array.isArray(fields.people))
    return fields.people.filter((p): p is string => typeof p === 'string')
  // A note written when it could only be about one person.
  return typeof fields.personId === 'string' ? [fields.personId] : []
}

export function readNotes(rows: readonly StoredRow[], days: readonly StoredRow[]): Note[] {
  const dates = new Map(days.map((d) => [d.id, String(d.fields.date ?? '') || null]))
  return rows.map((r) => ({
    id: r.id,
    dayId: String(r.fields.dayId),
    date: dates.get(String(r.fields.dayId)) ?? null,
    body: String(r.fields.body ?? ''),
    kind: (r.fields.kind as NoteKind | null) ?? null,
    people: peopleOf(r.fields),
    depth: Math.min(MAX_DEPTH, Math.max(0, Number(r.fields.depth ?? 0))),
    position: Number(r.fields.position ?? Number(r.fields.createdAt ?? 0) * POSITION_STEP),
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
 * tasks and unpinned notes stay with the day they were written. Carried notes are pinned first,
 * then oldest first (the oldest open task is the most overdue). The day itself reads top to
 * bottom as it was written. A task in `keep` stays in view after it is checked off.
 */
export function notesForDay(
  notes: readonly Note[],
  dayId: string | null,
  date: string,
  keep: ReadonlySet<string> = new Set(),
): DayNotes {
  if (!dayId) return { carried: [], today: [] }
  const carried = notes
    .filter(
      (n) =>
        n.dayId !== dayId &&
        n.date !== null &&
        n.date < date &&
        (n.pinned || (n.isTask && (n.doneAt === null || keep.has(n.id)))),
    )
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || a.createdAt - b.createdAt)
  const today = notes
    .filter((n) => n.dayId === dayId)
    .sort((a, b) => a.position - b.position || a.createdAt - b.createdAt)
  return { carried, today }
}
