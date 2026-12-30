import { uuidv7 } from '@flexhub/shared'
import { openEngine } from '../sync/runtime'
import { dayIdFor } from '../team/actions'
import { type Note, type NoteKind, POSITION_STEP } from './model'

async function engine() {
  const e = await openEngine()
  if (!e) throw new Error('This browser cannot store data on the device.')
  return e
}

/** The parts of a line that change as you work on it. */
export type LineFields = Partial<
  Pick<Note, 'body' | 'kind' | 'people' | 'isTask' | 'pinned' | 'doneAt' | 'depth' | 'position'>
>

export type LineWrite =
  | { id: string; create: Note }
  | { id: string; change: LineFields }
  | { id: string; remove: true }

/** `personId` is kept alongside the list for a device still running the version before it. */
const stored = (fields: LineFields) =>
  fields.people ? { ...fields, personId: fields.people[0] ?? null } : { ...fields }

/** Saves several lines in one step: a split, a join or an indent is never half done. */
export async function writeLines(writes: readonly LineWrite[]): Promise<void> {
  if (writes.length === 0) return
  const e = await engine()
  // A new line goes on the day it was begun on, whichever day is showing by now.
  const dayIds = new Map<string, string>()
  for (const w of writes) {
    const date = 'create' in w ? w.create.date : null
    if (!date || dayIds.has(date)) continue
    const dayId = await dayIdFor(date)
    dayIds.set(date, dayId)
    if (!(await e.row('days', dayId))) await e.update('days', dayId, { date, deletedAt: null })
  }
  await e.writeMany(
    writes.map((w) => {
      if ('remove' in w) return { table: 'notes' as const, id: w.id, fields: {}, remove: true }
      if ('change' in w) return { table: 'notes' as const, id: w.id, fields: stored(w.change) }
      const { id: _, date, dayId, ...fields } = w.create
      return {
        table: 'notes' as const,
        id: w.id,
        fields: { ...stored(fields), dayId: dayIds.get(date ?? '') ?? dayId, deletedAt: null },
      }
    }),
  )
}

export interface NoteForm {
  body: string
  kind: NoteKind | null
  people: string[]
  isTask: boolean
  pinned: boolean
}

/** A new note written from somewhere other than the notes page. It goes at the end of its day. */
export async function saveNote(args: {
  date: string
  form: NoteForm
  now?: number
}): Promise<string> {
  const id = uuidv7()
  const createdAt = args.now ?? Date.now()
  await writeLines([
    {
      id,
      create: {
        ...args.form,
        body: args.form.body.trim(),
        id,
        dayId: await dayIdFor(args.date),
        date: args.date,
        depth: 0,
        position: createdAt * POSITION_STEP,
        doneAt: null,
        createdAt,
      },
    },
  ])
  return id
}

export async function removeNote(id: string): Promise<void> {
  await (await engine()).remove('notes', id)
}

export async function restoreNote(id: string): Promise<void> {
  await (await engine()).update('notes', id, { deletedAt: null })
}
