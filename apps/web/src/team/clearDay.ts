import type { TableName } from '@flexhub/shared'
import type { StoredRow } from '../sync/db'
import { openEngine } from '../sync/runtime'
import { dayIdFor } from './actions'
/** Everything one day owns, found so it can be removed together and put back together. */
export interface DayClear {
  dayId: string
  shifts: string[]
  entries: string[]
  spikes: string[]
  batches: string[]
  notes: string[]
  /** People who are on no other day and have no note elsewhere: leftovers of a wrong grid. */
  people: string[]
  /** The day's forecast before it was cleared, so Undo can put it back. */
  forecast: { opu: unknown; sfs: unknown } | null
}
export interface DayRows {
  days: readonly StoredRow[]
  dayTms: readonly StoredRow[]
  scheduleEntries: readonly StoredRow[]
  spikes: readonly StoredRow[]
  batchEvents: readonly StoredRow[]
  notes: readonly StoredRow[]
}
const ids = (rows: readonly StoredRow[], dayId: string) =>
  rows.filter((r) => r.fields.dayId === dayId).map((r) => r.id)
/**
 * What clearing a day removes. People themselves are not part of a day: they stay for other days,
 * except those who appear nowhere else (no other shift, no note), which are what a grid sent to
 * the wrong day leaves behind.
 */
export function planClear(dayId: string, rows: DayRows): DayClear {
  const here = rows.dayTms.filter((r) => r.fields.dayId === dayId)
  const elsewhere = new Set(
    rows.dayTms.filter((r) => r.fields.dayId !== dayId).map((r) => String(r.fields.personId)),
  )
  for (const n of rows.notes) {
    if (n.fields.dayId === dayId) continue
    if (n.fields.personId) elsewhere.add(String(n.fields.personId))
    if (Array.isArray(n.fields.people)) for (const p of n.fields.people) elsewhere.add(String(p))
  }
  const day = rows.days.find((r) => r.id === dayId)
  const hasForecast = !!day && (day.fields.forecastOpu != null || day.fields.forecastSfs != null)
  return {
    dayId,
    shifts: here.map((r) => r.id),
    entries: ids(rows.scheduleEntries, dayId),
    spikes: ids(rows.spikes, dayId),
    batches: ids(rows.batchEvents, dayId),
    notes: ids(rows.notes, dayId),
    people: [
      ...new Set(here.map((r) => String(r.fields.personId)).filter((p) => !elsewhere.has(p))),
    ],
    forecast: hasForecast
      ? { opu: day?.fields.forecastOpu ?? null, sfs: day?.fields.forecastSfs ?? null }
      : null,
  }
}
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
/** What clearing will remove, in words, leaving out what is not there. */
export function describeClear(c: DayClear): string {
  const parts = [
    c.shifts.length > 0 ? count(c.shifts.length, 'team member', 'team members') : '',
    c.entries.length > 0 ? count(c.entries.length, 'break or meal', 'breaks and meals') : '',
    c.batches.length > 0 ? count(c.batches.length, 'batch timer', 'batch timers') : '',
    c.spikes.length > 0 ? count(c.spikes.length, 'spike', 'spikes') : '',
    c.notes.length > 0 ? count(c.notes.length, 'note', 'notes') : '',
    c.forecast ? 'the forecast' : '',
  ].filter(Boolean)
  if (parts.length === 0) return 'Nothing is on this day.'
  const last = parts.pop()
  return `${parts.length > 0 ? `${parts.join(', ')} and ` : ''}${last}`
}
export const isEmpty = (c: DayClear): boolean =>
  c.shifts.length + c.entries.length + c.spikes.length + c.batches.length + c.notes.length === 0 &&
  c.forecast === null
async function engine() {
  const e = await openEngine()
  if (!e) throw new Error('This browser cannot store data on the device.')
  return e
}
/** Looks at what a day holds right now. */
export async function inspectDay(date: string): Promise<DayClear> {
  const e = await engine()
  const [days, dayTms, scheduleEntries, spikes, batchEvents, notes] = await Promise.all([
    e.rows('days'),
    e.rows('dayTms'),
    e.rows('scheduleEntries'),
    e.rows('spikes'),
    e.rows('batchEvents'),
    e.rows('notes'),
  ])
  return planClear(await dayIdFor(date), {
    days,
    dayTms,
    scheduleEntries,
    spikes,
    batchEvents,
    notes,
  })
}
/** Removes it all. Every row is only marked deleted, so `restoreDay` can bring it back. */
export async function clearDay(c: DayClear, options: { people: boolean }): Promise<void> {
  const e = await engine()
  const gone = (table: TableName, ids: readonly string[]) =>
    ids.map((id) => ({ table, id, fields: {}, remove: true }))
  await e.writeMany([
    ...gone('dayTms', c.shifts),
    ...gone('scheduleEntries', c.entries),
    ...gone('spikes', c.spikes),
    ...gone('batchEvents', c.batches),
    ...gone('notes', c.notes),
    ...(options.people ? gone('people', c.people) : []),
  ])
  if (c.forecast) await e.update('days', c.dayId, { forecastOpu: null, forecastSfs: null })
}
/** Undo for `clearDay`: a newer write on every row, so it wins on every device. */
export async function restoreDay(c: DayClear, options: { people: boolean }): Promise<void> {
  const e = await engine()
  const back = { deletedAt: null }
  const again = (table: TableName, ids: readonly string[]) =>
    ids.map((id) => ({ table, id, fields: back }))
  await e.writeMany([
    ...again('dayTms', c.shifts),
    ...again('scheduleEntries', c.entries),
    ...again('spikes', c.spikes),
    ...again('batchEvents', c.batches),
    ...again('notes', c.notes),
    ...(options.people ? again('people', c.people) : []),
  ])
  if (c.forecast)
    await e.update('days', c.dayId, { forecastOpu: c.forecast.opu, forecastSfs: c.forecast.sfs })
}
