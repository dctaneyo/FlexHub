import { buildSchedule, type PlannedEntry, uuidv7 } from '@flexhub/shared'
import { openEngine } from '../sync/runtime'
import { dayIdFor } from '../team/actions'
import type { Member } from '../team/roster'
import { diffSchedule, type EntryRow, needs, type SpikeRow, toShift } from './model'

async function engine() {
  const e = await openEngine()
  if (!e) throw new Error('This browser cannot store data on the device.')
  return e
}

async function ensureDay(date: string): Promise<string> {
  const e = await engine()
  const dayId = await dayIdFor(date)
  if (!(await e.row('days', dayId))) await e.update('days', dayId, { date, deletedAt: null })
  return dayId
}

/** Plans the day again. Locked entries stay put; everything else is placed afresh around them. */
export async function buildDay(args: {
  date: string
  members: readonly Member[]
  entries: readonly EntryRow[]
  spikes: readonly SpikeRow[]
}): Promise<{ created: number; moved: number; removed: number; problems: number }> {
  const e = await engine()
  const dayId = await ensureDay(args.date)
  const result = buildSchedule({
    shifts: args.members.map(toShift),
    spikes: args.spikes,
    locked: args.entries.filter((x) => x.locked),
  })
  const scheduled = new Set(args.members.filter((m) => !needs(m).reason).map((m) => m.id))
  const diff = diffSchedule(args.entries, result.entries, scheduled)
  for (const p of diff.create) await e.update('scheduleEntries', uuidv7(), entryFields(dayId, p))
  for (const u of diff.update)
    await e.update('scheduleEntries', u.id, { startMin: u.startMin, reason: u.reason })
  for (const id of diff.remove) await e.remove('scheduleEntries', id)
  return {
    created: diff.create.length,
    moved: diff.update.length,
    removed: diff.remove.length,
    problems: result.problems.length,
  }
}

const entryFields = (dayId: string, p: PlannedEntry) => ({
  dayId,
  dayTmId: p.shiftId,
  kind: p.kind,
  startMin: p.startMin,
  lengthMin: p.lengthMin,
  locked: p.locked,
  reason: p.reason,
  deletedAt: null,
})

/** A manual change stays where you put it: it is locked, so rebuilding never moves it. */
export async function saveEntry(args: {
  date: string
  id?: string
  shiftId: string
  kind: 'break' | 'meal'
  startMin: number
  lengthMin: number
  locked: boolean
}): Promise<void> {
  const e = await engine()
  const dayId = await ensureDay(args.date)
  const fields = { startMin: args.startMin, locked: args.locked, reason: null }
  if (args.id) await e.update('scheduleEntries', args.id, fields)
  else
    await e.update('scheduleEntries', uuidv7(), {
      ...fields,
      dayId,
      dayTmId: args.shiftId,
      kind: args.kind,
      lengthMin: args.lengthMin,
      deletedAt: null,
    })
}

export async function removeEntry(id: string): Promise<void> {
  await (await engine()).remove('scheduleEntries', id)
}
export async function restoreEntry(id: string): Promise<void> {
  await (await engine()).update('scheduleEntries', id, { deletedAt: null })
}

export async function saveSpike(args: {
  date: string
  id?: string
  startMin: number
  delta: number
}): Promise<void> {
  const e = await engine()
  const dayId = await ensureDay(args.date)
  await e.update('spikes', args.id ?? uuidv7(), {
    startMin: args.startMin,
    delta: args.delta,
    ...(args.id ? {} : { dayId, deletedAt: null }),
  })
}
/** The typed-in forecast numbers for the day, shown on the plan. */
export async function saveForecast(args: {
  date: string
  opu: string
  sfs: string
}): Promise<void> {
  const e = await engine()
  const dayId = await ensureDay(args.date)
  await e.update('days', dayId, {
    forecastOpu: args.opu || null,
    forecastSfs: args.sfs || null,
  })
}

export async function removeSpike(id: string): Promise<void> {
  await (await engine()).remove('spikes', id)
}
