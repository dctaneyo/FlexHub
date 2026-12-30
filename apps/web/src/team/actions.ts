import { type ImportRow, type PasteRow, stableUuid, uuidv7 } from '@flexhub/shared'
import { openEngine } from '../sync/runtime'
import { toStored } from './centers'
import { relink } from './links'
import { type Member, type MemberForm, parseBadges } from './roster'
import type { SupportStint } from './support'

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
  knownPeople: ReadonlyArray<{ id: string; employeeId: string | null }>
  /** Who is on the day, so a link to a partner can be kept the same from both sides. */
  members?: readonly Pick<Member, 'id' | 'partnerId'>[]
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
  // Where they usually work is set the first time they are added, or when it is edited on their
  // profile. Adding someone known to a different center for a day leaves it alone, and so does
  // typing the ID of someone known.
  const home = args.personId
    ? { homeCenter: toStored(form.homeCenter) }
    : match
      ? {}
      : { homeCenter: toStored(form.workCenter) }
  await engine.update('people', personId, {
    gridName: form.gridName.trim(),
    preferredName: form.preferredName.trim() || null,
    employeeId: employeeId || null,
    ...home,
    deletedAt: null,
  })
  const shiftId = memberId ?? uuidv7()
  const shift = {
    personId,
    startMin: form.startMin as number,
    endMin: form.endMin as number,
    badges: parseBadges(form.badges),
    isTl: form.isTl,
    callOut: form.callOut,
    sfs: form.sfs,
    training: form.training,
    workCenter: toStored(form.workCenter),
    arrivedMin: form.arrivedMin,
    leftMin: form.leftMin,
  }
  if (memberId) await engine.update('dayTms', memberId, shift)
  else
    await engine.update('dayTms', shiftId, {
      ...shift,
      dayId,
      source: 'manual',
      partnerId: null,
      deletedAt: null,
    })
  // The link is kept on both people, so it reads the same whichever one you open.
  const current = new Map((args.members ?? []).map((m) => [m.id, m.partnerId]))
  current.set(shiftId, current.get(shiftId) ?? null)
  const changes = relink(shiftId, form.partnerId, current)
  for (const [id, partnerId] of changes) {
    // A shift made just now already says "no partner", so only a real change needs another write.
    const was = id === shiftId && !memberId ? null : (current.get(id) ?? null)
    if (was !== partnerId) await engine.update('dayTms', id, { partnerId })
  }
}

/** A one-tap change to one person's day: called out, arrived, leaving, or in training. */
export async function quickUpdate(
  shiftId: string,
  patch: {
    callOut?: boolean
    training?: boolean
    isTl?: boolean
    sfs?: boolean
    arrivedMin?: number | null
    leftMin?: number | null
  },
): Promise<void> {
  const engine = await openEngine()
  if (!engine) throw new Error('This browser cannot store data on the device.')
  await engine.update('dayTms', shiftId, patch)
}

/** Changes who a person is, on every day: their name, nickname, ID and where they usually work. */
export async function savePerson(args: {
  personId: string
  gridName: string
  preferredName: string
  employeeId: string
  homeCenter: string | null
  fulfillmentTrained: boolean
}): Promise<void> {
  const engine = await openEngine()
  if (!engine) throw new Error('This browser cannot store data on the device.')
  await engine.update('people', args.personId, {
    gridName: args.gridName.trim(),
    preferredName: args.preferredName.trim() || null,
    employeeId: args.employeeId.trim() || null,
    homeCenter: toStored(args.homeCenter),
    fulfillmentTrained: args.fulfillmentTrained,
    deletedAt: null,
  })
}
/** Brings someone from another work center onto the Floor for the day, or sends them back. */
export async function setHelping(shiftId: string, helping: boolean): Promise<void> {
  const engine = await openEngine()
  if (!engine) throw new Error('This browser cannot store data on the device.')
  await engine.update('dayTms', shiftId, { helping })
}
/** Where a Fulfillment team member has been supporting today, as a whole list (so Undo is a set). */
export async function setSupport(shiftId: string, support: readonly SupportStint[]): Promise<void> {
  const engine = await openEngine()
  if (!engine) throw new Error('This browser cannot store data on the device.')
  await engine.update('dayTms', shiftId, { support: [...support] })
}
/** Badges and who to take breaks and meals with, for one person on one day. */
export async function saveToday(args: {
  shiftId: string
  badges: string
  partnerId: string | null
  members: readonly Pick<Member, 'id' | 'partnerId'>[]
}): Promise<void> {
  const engine = await openEngine()
  if (!engine) throw new Error('This browser cannot store data on the device.')
  await engine.update('dayTms', args.shiftId, { badges: parseBadges(args.badges) })
  // The link is kept on both people, so it reads the same whichever one you open.
  const current = new Map(args.members.map((m) => [m.id, m.partnerId]))
  for (const [id, partnerId] of relink(args.shiftId, args.partnerId, current)) {
    if ((current.get(id) ?? null) !== partnerId) await engine.update('dayTms', id, { partnerId })
  }
}
/** Marks team members as on the SFS team for their day, or not. Each day is chosen on its own. */
export async function setSfs(shiftIds: readonly string[], sfs: boolean): Promise<void> {
  const engine = await openEngine()
  if (!engine) throw new Error('This browser cannot store data on the device.')
  await engine.writeMany(shiftIds.map((id) => ({ table: 'dayTms', id, fields: { sfs } })))
}

export async function removeMember(id: string): Promise<void> {
  await (await openEngine())?.remove('dayTms', id)
}
/** Undo for a removal: clears the delete mark with a newer write, so it wins on every device. */
export async function restoreMember(id: string): Promise<void> {
  await (await openEngine())?.update('dayTms', id, { deletedAt: null })
}

/** Adds or updates the ticked rows of a grid on a day. Works offline once the grid has been read. */
export async function applyImport(
  date: string,
  items: ReadonlyArray<{
    row: ImportRow
    personId: string | null
    memberId: string | null
    status: 'new' | 'update' | 'same'
  }>,
): Promise<void> {
  const engine = await openEngine()
  if (!engine) throw new Error('This browser cannot store data on the device.')
  const dayId = await dayIdFor(date)
  if (!(await engine.row('days', dayId))) {
    await engine.update('days', dayId, { date, deletedAt: null })
  }
  const changes: Parameters<typeof engine.writeMany>[0][number][] = []
  for (const { row, personId: known, memberId, status } of items) {
    if (status === 'same') continue
    const personId = known ?? (await stableUuid(`person:${row.employeeId}`))
    // The grid owns the name and ID. A nickname you set is never touched.
    changes.push({
      table: 'people',
      id: personId,
      fields: { gridName: row.gridName, employeeId: row.employeeId, deletedAt: null },
    })
    const shift = {
      personId,
      startMin: row.startMin,
      endMin: row.endMin,
      badges: row.badges,
      isTl: row.isTl,
    }
    changes.push(
      memberId
        ? { table: 'dayTms', id: memberId, fields: shift }
        : {
            table: 'dayTms',
            id: uuidv7(),
            fields: { ...shift, dayId, callOut: false, source: 'import', deletedAt: null },
          },
    )
  }
  await engine.writeMany(changes)
}
/**
 * Adds or updates the ticked rows of a pasted grid. A person seen before keeps their nickname and
 * where they usually work; someone new is from the work center they are first found in. A shift
 * that is already there is changed only in what the grid owns (hours, badges, team lead and work
 * center), so a call-out or an SFS mark made today stays.
 */
export async function applyPaste(
  date: string,
  items: ReadonlyArray<{
    row: PasteRow
    personId: string | null
    memberId: string | null
    status: 'new' | 'update' | 'same'
  }>,
): Promise<void> {
  const engine = await openEngine()
  if (!engine) throw new Error('This browser cannot store data on the device.')
  const dayId = await dayIdFor(date)
  if (!(await engine.row('days', dayId))) {
    await engine.update('days', dayId, { date, deletedAt: null })
  }
  const seen = new Set<string>()
  const changes: Parameters<typeof engine.writeMany>[0][number][] = []
  for (const { row, personId: known, memberId, status } of items) {
    if (status === 'same') continue
    const personId = known ?? (await stableUuid(`person:${row.employeeId}`))
    // A person with two shifts is written once.
    if (!seen.has(personId)) {
      seen.add(personId)
      changes.push({
        table: 'people',
        id: personId,
        fields: {
          gridName: row.gridName,
          employeeId: row.employeeId,
          ...(known ? {} : { homeCenter: toStored(row.center) }),
          deletedAt: null,
        },
      })
    }
    const shift = {
      personId,
      startMin: row.startMin,
      endMin: row.endMin,
      badges: row.badges,
      isTl: row.isTl,
      workCenter: toStored(row.center),
    }
    changes.push(
      memberId
        ? { table: 'dayTms', id: memberId, fields: shift }
        : {
            table: 'dayTms',
            id: uuidv7(),
            fields: { ...shift, dayId, callOut: false, source: 'import', deletedAt: null },
          },
    )
  }
  // The whole day in one step: saved together, and every screen redraws once.
  await engine.writeMany(changes)
}
/**
 * Joins two profiles of one person into the second: their days and notes move over, and the first
 * profile is removed. A nickname the second does not have is kept. Returns how many days they are
 * now on twice, since both profiles had a shift that day; those are left for you to remove, so no
 * batch or schedule is lost with them.
 */
export async function mergePeople(fromId: string, toId: string): Promise<{ twice: number }> {
  const engine = await openEngine()
  if (!engine) throw new Error('This browser cannot store data on the device.')
  if (fromId === toId) return { twice: 0 }
  const shifts = await engine.rows('dayTms')
  const target = new Set(
    shifts.filter((r) => r.fields.personId === toId).map((r) => r.fields.dayId),
  )
  let twice = 0
  for (const row of shifts.filter((r) => r.fields.personId === fromId)) {
    if (target.has(row.fields.dayId)) twice++
    await engine.update('dayTms', row.id, { personId: toId })
  }
  for (const note of await engine.rows('notes')) {
    const list = Array.isArray(note.fields.people) ? (note.fields.people as string[]) : null
    if (note.fields.personId !== fromId && !list?.includes(fromId)) continue
    const people = list && [...new Set(list.map((p) => (p === fromId ? toId : p)))]
    await engine.update(
      'notes',
      note.id,
      people ? { people, personId: people[0] ?? null } : { personId: toId },
    )
  }
  const from = await engine.row('people', fromId)
  const to = await engine.row('people', toId)
  if (from?.fields.preferredName && !to?.fields.preferredName)
    await engine.update('people', toId, { preferredName: from.fields.preferredName })
  await engine.remove('people', fromId)
  return { twice }
}
