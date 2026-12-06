import {
  BREAK,
  MEAL,
  type PlannedEntry,
  type ScheduleShift,
  type SkipReason,
  type Spike,
  skipReason,
} from '@flexhub/shared'
import type { StoredRow } from '../sync/db'
import type { Member } from '../team/roster'

export interface EntryRow {
  id: string
  /** The team member's shift row on this day. */
  shiftId: string
  kind: 'break' | 'meal'
  startMin: number
  lengthMin: number
  locked: boolean
  reason: string | null
}
export interface SpikeRow extends Spike {
  id: string
}

export function entriesFor(dayId: string | null, rows: readonly StoredRow[]): EntryRow[] {
  if (!dayId) return []
  return rows
    .filter((r) => r.fields.dayId === dayId)
    .map((r) => ({
      id: r.id,
      shiftId: String(r.fields.dayTmId),
      kind: r.fields.kind === 'meal' ? ('meal' as const) : ('break' as const),
      startMin: Number(r.fields.startMin),
      lengthMin: Number(r.fields.lengthMin),
      locked: r.fields.locked === true,
      reason: (r.fields.reason as string | null) ?? null,
    }))
}

export function spikesFor(dayId: string | null, rows: readonly StoredRow[]): SpikeRow[] {
  if (!dayId) return []
  return rows
    .filter((r) => r.fields.dayId === dayId)
    .map((r) => ({ id: r.id, startMin: Number(r.fields.startMin), delta: Number(r.fields.delta) }))
    .sort((a, b) => a.startMin - b.startMin)
}

export const toShift = (m: Member): ScheduleShift => ({
  id: m.id,
  startMin: m.startMin,
  endMin: m.endMin,
  isTl: m.isTl,
  callOut: m.callOut,
  sfs: m.sfs,
  training: m.training,
  partnerId: m.partnerId,
  label: m.name,
})

/** What a team member needs: nothing, or a break, or a break and a meal. */
export function needs(m: Member): { reason: SkipReason | null; break: boolean; meal: boolean } {
  const reason = skipReason(toShift(m))
  if (reason) return { reason, break: false, meal: false }
  return { reason: null, break: true, meal: m.endMin - m.startMin >= MEAL.minShift }
}

/** Scheduled people who are missing a break or meal they need, for the "rebuild" nudge. */
export function missingEntries(members: readonly Member[], entries: readonly EntryRow[]): number {
  return members.filter((m) => {
    const n = needs(m)
    if (n.reason) return false
    const mine = entries.filter((e) => e.shiftId === m.id)
    return (
      (n.break && !mine.some((e) => e.kind === 'break')) ||
      (n.meal && !mine.some((e) => e.kind === 'meal'))
    )
  }).length
}

export interface ScheduleDiff {
  create: PlannedEntry[]
  update: Array<{ id: string; startMin: number; reason: string | null }>
  remove: string[]
}

/**
 * What to write so the day matches a new plan, touching as little as possible. Locked entries are
 * never changed. Entries for people who no longer need one are removed. An entry that did not move
 * is not written again, so devices have nothing extra to sync.
 */
export function diffSchedule(
  existing: readonly EntryRow[],
  planned: readonly PlannedEntry[],
  scheduled: ReadonlySet<string>,
): ScheduleDiff {
  const diff: ScheduleDiff = { create: [], update: [], remove: [] }
  const key = (shiftId: string, kind: string) => `${shiftId}|${kind}`
  const current = new Map<string, EntryRow>()
  for (const e of existing) {
    if (!scheduled.has(e.shiftId)) {
      diff.remove.push(e.id)
      continue
    }
    const k = key(e.shiftId, e.kind)
    if (current.has(k)) diff.remove.push(e.id)
    else current.set(k, e)
  }
  const wanted = new Set<string>()
  for (const p of planned) {
    const k = key(p.shiftId, p.kind)
    wanted.add(k)
    const have = current.get(k)
    if (!have) diff.create.push(p)
    else if (have.locked) continue
    else if (have.startMin !== p.startMin || have.reason !== p.reason)
      diff.update.push({ id: have.id, startMin: p.startMin, reason: p.reason })
  }
  for (const [k, e] of current) if (!wanted.has(k) && !e.locked) diff.remove.push(e.id)
  return diff
}

/** The most people on break and on meal at once, for the summary line. */
export function peaks(entries: readonly EntryRow[]): { breaks: number; meals: number } {
  const peak = (kind: 'break' | 'meal') => {
    const on = new Map<number, number>()
    for (const e of entries)
      if (e.kind === kind)
        for (
          let q = Math.floor(e.startMin / 15);
          q < Math.floor(e.startMin / 15) + Math.ceil(e.lengthMin / 15);
          q++
        )
          on.set(q, (on.get(q) ?? 0) + 1)
    return Math.max(0, ...on.values())
  }
  return { breaks: peak('break'), meals: peak('meal') }
}

export const defaultStart = (m: Member, kind: 'break' | 'meal') =>
  Math.round((m.startMin + (kind === 'break' ? BREAK.ideal : MEAL.earliest + 60)) / 15) * 15
