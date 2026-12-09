import {
  DEFAULT_RULES,
  fitsRules,
  type PlannedEntry,
  type Rules,
  type ScheduleShift,
  type SkipReason,
  type Spike,
  skipReason,
} from '@flexhub/shared'
import { minutesIntoDay } from '../batches/timer'
import type { StoredRow } from '../sync/db'
import { isOwned } from '../team/centers'
import { type Member, working } from '../team/roster'

export interface EntryRow {
  id: string
  /** The team member's shift row on this day. */
  shiftId: string
  kind: 'break' | 'meal'
  startMin: number
  lengthMin: number
  locked: boolean
  reason: string | null
  /** When it was actually started, in epoch milliseconds, once it has been. */
  takenAt: number | null
  /** When they came back from it, once that is recorded. Until then it is assumed by its length. */
  returnedAt?: number | null
  /** When it was marked as skipped, so it stops asking for a break or meal that will not happen. */
  skippedAt?: number | null
}
/**
 * Taken, or a break that was skipped: either way it no longer needs doing, and a rebuild leaves it
 * as it is. A meal is never skipped: it counts as done only once it has been taken.
 */
export const isDone = (e: Pick<EntryRow, 'takenAt' | 'skippedAt' | 'kind'>): boolean =>
  e.takenAt !== null || (e.kind === 'break' && e.skippedAt != null)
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
      takenAt: typeof r.fields.takenAt === 'number' ? r.fields.takenAt : null,
      returnedAt: typeof r.fields.returnedAt === 'number' ? r.fields.returnedAt : null,
      skippedAt: typeof r.fields.skippedAt === 'number' ? r.fields.skippedAt : null,
    }))
}

/** The moment a break or meal was planned to start, on its day. */
export function plannedAt(date: string, entry: Pick<EntryRow, 'startMin'>): number {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1).getTime() + entry.startMin * 60_000
}
export function spikesFor(dayId: string | null, rows: readonly StoredRow[]): SpikeRow[] {
  if (!dayId) return []
  return rows
    .filter((r) => r.fields.dayId === dayId)
    .map((r) => ({ id: r.id, startMin: Number(r.fields.startMin), delta: Number(r.fields.delta) }))
    .sort((a, b) => a.startMin - b.startMin)
}

/** The planner's view of a team member: the hours actually being worked, and who they go with. */
export const toShift = (m: Member): ScheduleShift => ({
  id: m.id,
  ...working(m),
  scheduledStartMin: m.startMin,
  isTl: m.isTl,
  callOut: m.callOut,
  sfs: m.sfs,
  training: m.training,
  partnerId: m.partnerId,
  label: m.name,
  otherCenter: !isOwned(m.workCenter),
})

/** What a team member needs: nothing, or a break, or a break and a meal. */
export function needs(
  m: Member,
  rules: Rules = DEFAULT_RULES,
): { reason: SkipReason | null; break: boolean; meal: boolean } {
  const reason = skipReason(toShift(m), rules)
  if (reason) return { reason, break: false, meal: false }
  const { startMin, endMin } = working(m)
  return { reason: null, break: true, meal: endMin - startMin >= rules.meal.minShift }
}

/** Scheduled people who are missing a break or meal they need, for the "rebuild" nudge. */
export function missingEntries(
  members: readonly Member[],
  entries: readonly EntryRow[],
  rules: Rules = DEFAULT_RULES,
): number {
  return members.filter((m) => {
    const n = needs(m, rules)
    if (n.reason) return false
    const mine = entries.filter((e) => e.shiftId === m.id)
    return (
      (n.break && !mine.some((e) => e.kind === 'break')) ||
      (n.meal && !mine.some((e) => e.kind === 'meal'))
    )
  }).length
}

/**
 * Entries that no longer fit: they belong to someone who no longer needs one (they left early, or
 * the shift is now too short), or they sit outside the rules for the hours actually worked, such
 * as after a late arrival. Entries set by hand and ones already taken are left alone.
 */
export function staleEntries(
  members: readonly Member[],
  entries: readonly EntryRow[],
  rules: Rules = DEFAULT_RULES,
): EntryRow[] {
  const byId = new Map(members.map((m) => [m.id, m]))
  return entries.filter((e) => {
    const m = byId.get(e.shiftId)
    if (!m || e.locked || isDone(e)) return false
    if (!needs(m, rules)[e.kind]) return true
    return !fitsRules(e, working(m), rules)
  })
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
  // When someone has the same break or meal more than once, the one that happened stays, then the
  // one that was set by hand, then the earliest. The others are removed, unless they happened too.
  const rank = (e: EntryRow) => (isDone(e) ? 0 : e.locked ? 1 : 2)
  const ordered = [...existing].sort((a, b) => rank(a) - rank(b) || a.startMin - b.startMin)
  for (const e of ordered) {
    if (!scheduled.has(e.shiftId)) {
      // A break that was taken is a record of what happened, so it stays.
      if (!isDone(e)) diff.remove.push(e.id)
      continue
    }
    const k = key(e.shiftId, e.kind)
    if (current.has(k)) {
      if (!isDone(e)) diff.remove.push(e.id)
    } else current.set(k, e)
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
  for (const [k, e] of current)
    if (!wanted.has(k) && !e.locked && !isDone(e)) diff.remove.push(e.id)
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

export const defaultStart = (m: Member, kind: 'break' | 'meal', rules: Rules = DEFAULT_RULES) =>
  Math.round(
    (working(m).startMin + (kind === 'break' ? rules.break.ideal : rules.meal.earliest + 60)) / 15,
  ) * 15

/** What has already happened, as far as a rebuild is concerned, and where the planner may start. */
export interface Fixed {
  /** Entries to leave exactly as they are: taken, kept by hand, or whose time has already come. */
  entries: EntryRow[]
  /** Nothing new is placed before this time of day. Undefined when the whole day is being planned. */
  notBefore: number | undefined
}

/**
 * Once a schedule is in use, a rebuild must not rewrite the morning. Anything already taken stays
 * (at the quarter hour it really happened), anything whose time has come stays as planned, and
 * anything new is placed from the next quarter hour on. Before any entry exists, or on a day that is
 * not today, the whole day is planned.
 */
export function fixedForRebuild(entries: readonly EntryRow[], date: string, now: number): Fixed {
  const minutesNow = minutesIntoDay(date, now)
  const inUse = minutesNow !== null && entries.length > 0
  const fixed = entries.map((e) => {
    // Where a taken break really was, to the nearest quarter hour, so the planner counts it there.
    const actual = e.takenAt !== null ? minutesIntoDay(date, e.takenAt) : null
    const startMin = actual !== null ? Math.round(actual / 15) * 15 : e.startMin
    const past = inUse && e.startMin < (minutesNow as number)
    return e.locked || isDone(e) || past ? { ...e, locked: true, startMin } : e
  })
  return {
    entries: fixed,
    notBefore: inUse ? Math.ceil((minutesNow as number) / 15) * 15 : undefined,
  }
}
