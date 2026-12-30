import { uuidv7 } from '@flexhub/shared'
import { openEngine } from '../sync/runtime'
import { dayIdFor } from '../team/actions'
import type { NoteKind } from './model'

async function engine() {
  const e = await openEngine()
  if (!e) throw new Error('This browser cannot store data on the device.')
  return e
}

export interface NoteForm {
  body: string
  kind: NoteKind | null
  personId: string | null
  isTask: boolean
  pinned: boolean
}

export async function saveNote(args: {
  date: string
  id?: string
  form: NoteForm
  now?: number
}): Promise<string> {
  const e = await engine()
  const { form } = args
  const fields = {
    body: form.body.trim(),
    kind: form.kind,
    personId: form.personId,
    isTask: form.isTask,
    pinned: form.pinned,
    // A note that stops being a task is no longer waiting to be done.
    ...(form.isTask ? {} : { doneAt: null }),
  }
  if (args.id) {
    await e.update('notes', args.id, fields)
    return args.id
  }
  const dayId = await dayIdFor(args.date)
  if (!(await e.row('days', dayId)))
    await e.update('days', dayId, { date: args.date, deletedAt: null })
  const id = uuidv7()
  await e.update('notes', id, {
    ...fields,
    dayId,
    doneAt: null,
    createdAt: args.now ?? Date.now(),
    deletedAt: null,
  })
  return id
}

/** Changes only what is given, the moment a chip is tapped on a note already written. */
export async function changeNote(
  id: string,
  fields: Partial<Pick<NoteForm, 'kind' | 'personId' | 'isTask' | 'pinned'>>,
): Promise<void> {
  await (await engine()).update('notes', id, {
    ...fields,
    // A note that stops being a task is no longer waiting to be done.
    ...(fields.isTask === false ? { doneAt: null } : {}),
  })
}
export async function setDone(id: string, done: boolean, now = Date.now()): Promise<void> {
  await (await engine()).update('notes', id, { doneAt: done ? now : null })
}
export async function removeNote(id: string): Promise<void> {
  await (await engine()).remove('notes', id)
}
export async function restoreNote(id: string): Promise<void> {
  await (await engine()).update('notes', id, { deletedAt: null })
}
