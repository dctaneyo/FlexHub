import { stableUuid, uuidv7 } from '@flexhub/shared'
import { openEngine } from '../sync/runtime'
import { type MemberForm, parseBadges } from './roster'

export const dayIdFor = (date: string) => stableUuid(`day:${date}`)

/** Saves a team member's shift on a day, and the person behind it. Works offline. */
export async function saveMember(args: {
  date: string
  form: MemberForm
  /** The day-row being edited, or undefined when adding. */
  memberId?: string
  /** The person it belongs to, when editing or when picking someone seen before. */
  personId?: string
  /** People already known, to reuse one when the typed ID matches. */
  knownPeople: ReadonlyArray<{ id: string; employeeId: string }>
}): Promise<void> {
  const engine = await openEngine()
  if (!engine) throw new Error('This browser cannot store data on the device.')
  const { date, form, memberId, knownPeople } = args
  const dayId = await dayIdFor(date)
  if (!(await engine.row('days', dayId))) {
    await engine.update('days', dayId, { date, deletedAt: null })
  }
  const employeeId = form.employeeId.trim()
  const match = employeeId ? knownPeople.find((p) => p.employeeId === employeeId) : undefined
  const personId =
    args.personId ?? match?.id ?? (employeeId ? await stableUuid(`person:${employeeId}`) : uuidv7())
  await engine.update('people', personId, {
    gridName: form.gridName.trim(),
    preferredName: form.preferredName.trim() || null,
    employeeId: employeeId || null,
    deletedAt: null,
  })
  const shift = {
    personId,
    startMin: form.startMin as number,
    endMin: form.endMin as number,
    badges: parseBadges(form.badges),
    isTl: form.isTl,
    callOut: form.callOut,
  }
  if (memberId) await engine.update('dayTms', memberId, shift)
  else
    await engine.update('dayTms', uuidv7(), {
      ...shift,
      dayId,
      source: 'manual',
      deletedAt: null,
    })
}

export async function removeMember(id: string): Promise<void> {
  await (await openEngine())?.remove('dayTms', id)
}
/** Undo for a removal: clears the delete mark with a newer write, so it wins on every device. */
export async function restoreMember(id: string): Promise<void> {
  await (await openEngine())?.update('dayTms', id, { deletedAt: null })
}
