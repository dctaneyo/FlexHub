import { isOwned } from '../team/centers'
import { type Member, working } from '../team/roster'
import type { EntryRow } from './model'
/** The span of the day a timeline shows, in minutes from midnight, on whole hours. */
export interface Range {
  from: number
  to: number
}
const DAY = 1440
/**
 * Someone who started the day before and is still working after midnight: shown at the start of
 * this day until they leave. Times are shifted into this day, so 1560 yesterday is 120 today.
 */
export interface Carried {
  id: string
  name: string
  /** When they started, the evening before: below zero, so 9p yesterday is -180. */
  startMin: number
  /** When they leave, in minutes into this day. */
  endMin: number
  /** All their breaks and meals, in minutes into this day: the evening's ones are below zero. */
  entries: EntryRow[]
}
/**
 * Whole hours from the earliest start to the latest end of anyone's shift or entry, never past
 * midnight: a shift that runs on is cut at the edge and marked there. When someone is still here
 * from the day before, the day starts at midnight so they have a place.
 */
export function timelineRange(
  members: readonly Member[],
  entries: readonly EntryRow[],
  carried = false,
): Range {
  let from = Number.POSITIVE_INFINITY
  let to = Number.NEGATIVE_INFINITY
  for (const m of members) {
    const h = working(m)
    from = Math.min(from, h.startMin)
    to = Math.max(to, h.endMin)
  }
  for (const e of entries) {
    if (e.startMin >= DAY) continue
    from = Math.min(from, e.startMin)
    to = Math.max(to, e.startMin + e.lengthMin)
  }
  if (!Number.isFinite(from) || !Number.isFinite(to))
    return { from: carried ? 0 : 6 * 60, to: carried ? 12 * 60 : 18 * 60 }
  const start = carried ? 0 : Math.max(0, Math.floor(from / 60) * 60)
  return { from: start, to: Math.min(DAY, Math.max(Math.ceil(to / 60) * 60, start + 60)) }
}
/** Where a minute sits across the range, as a percentage, kept on the page. */
export const percent = (min: number, range: Range): number =>
  Math.min(100, Math.max(0, ((min - range.from) / (range.to - range.from)) * 100))
/** The hour marks along the top. */
export function hourMarks(range: Range): number[] {
  const out: number[] = []
  for (let m = range.from; m <= range.to; m += 60) out.push(m)
  return out
}
/** Breaks and meals are placed on the quarter hour: a drag lands on :00, :15, :30 or :45. */
export const STEP = 15
/** A dragged time: to the nearest quarter hour, and kept inside the range. */
export function dragTo(startMin: number, deltaMin: number, lengthMin: number, range: Range) {
  const snapped = Math.round((startMin + deltaMin) / STEP) * STEP
  return Math.min(Math.max(snapped, range.from), Math.max(range.from, range.to - lengthMin))
}
/** Everyone in the order they arrive, then by name. */
export function byArrival(members: readonly Member[]): Member[] {
  return [...members].sort(
    (a, b) => working(a).startMin - working(b).startMin || a.name.localeCompare(b.name),
  )
}
/** Who from the day before is still working after midnight, with what they have after it. */
export function carriedOver(members: readonly Member[], entries: readonly EntryRow[]): Carried[] {
  const out: Carried[] = []
  for (const m of members) {
    const end = working(m).endMin
    if (m.callOut || end <= DAY) continue
    out.push({
      id: m.id,
      name: m.name,
      startMin: working(m).startMin - DAY,
      endMin: end - DAY,
      entries: entries
        .filter((e) => e.shiftId === m.id)
        .map((e) => ({ ...e, startMin: e.startMin - DAY })),
    })
  }
  return out.sort((a, b) => a.endMin - b.endMin || a.name.localeCompare(b.name))
}

/** The day before's night workers as they are on this day, for the Floor and the alerts. */
export interface CarriedCrew {
  /** Their shifts moved into this day: a shift that began at 9p yesterday began at -3 hours today. */
  members: Member[]
  /** Their breaks and meals, moved the same way. */
  entries: EntryRow[]
}
export const NO_CARRIED: CarriedCrew = { members: [], entries: [] }
export function carriedCrew(members: readonly Member[], entries: readonly EntryRow[]): CarriedCrew {
  const out: Member[] = []
  for (const m of members) {
    if (m.callOut || working(m).endMin <= DAY) continue
    out.push({
      ...m,
      startMin: m.startMin - DAY,
      endMin: m.endMin - DAY,
      arrivedMin: m.arrivedMin === null ? null : m.arrivedMin - DAY,
      leftMin: m.leftMin === null ? null : m.leftMin - DAY,
      partnerId: null,
    })
  }
  const ids = new Set(out.map((m) => m.id))
  return {
    members: out,
    // Only what belongs to this day: breaks and meals from midnight on, and one that was started
    // before midnight and is still going. What was left undone on the evening before stays with
    // that day, so it never turns up here as missed.
    entries: entries
      .filter((e) => ids.has(e.shiftId))
      .map((e) => ({ ...e, startMin: e.startMin - DAY }))
      .filter((e) => e.startMin >= 0 || (e.takenAt !== null && e.startMin + e.lengthMin > 0)),
  }
}
/** The night before's people for the schedule: Fulfillment's only, as on the day's own timeline. */
export const carriedForSchedule = (
  members: readonly Member[],
  entries: readonly EntryRow[],
): Carried[] =>
  carriedOver(
    members.filter((m) => isOwned(m.workCenter)),
    entries,
  )
/** How many hours the timeline shows across at once. */
export const WINDOW_MIN = 8 * 60
/** How far each arrow moves it. */
export const WINDOW_STEP_MIN = 2 * 60
/**
 * How far the timeline can go: from an hour before midnight (or before the earliest start, the
 * evening before) to an hour past midnight (or past the latest end, the next morning).
 */
export function timelineBounds(
  members: readonly Member[],
  entries: readonly EntryRow[],
  carried: readonly Carried[],
): Range {
  let from = 0
  let to = DAY
  for (const m of members) {
    const h = working(m)
    from = Math.min(from, h.startMin)
    to = Math.max(to, h.endMin)
  }
  for (const e of entries) to = Math.max(to, e.startMin + e.lengthMin)
  for (const c of carried) from = Math.min(from, c.startMin)
  return { from: Math.floor(from / 60) * 60 - 60, to: Math.ceil(to / 60) * 60 + 60 }
}
/** Where the window opens: an hour before now, or at the first start on another day. */
export function firstWindow(
  members: readonly Member[],
  bounds: Range,
  nowMin: number | null,
  carried: readonly Carried[] = [],
): number {
  // The day's own team first; with nobody of its own, the night crew still here from the day before.
  const starts =
    members.length > 0 ? members.map((m) => working(m).startMin) : carried.map((c) => c.startMin)
  const first = Math.min(...starts, Number.POSITIVE_INFINITY)
  const firstHour = Number.isFinite(first) ? Math.floor(first / 60) * 60 : 6 * 60
  // Today: an hour before now, but not hours before anyone is here, so a night crew is in sight.
  const want =
    nowMin !== null ? Math.max(Math.floor((nowMin - 60) / 60) * 60, firstHour - 60) : firstHour
  return clampWindow(want, bounds)
}
/** A window start kept inside the bounds. */
export const clampWindow = (from: number, bounds: Range): number =>
  Math.max(bounds.from, Math.min(from, Math.max(bounds.from, bounds.to - WINDOW_MIN)))
