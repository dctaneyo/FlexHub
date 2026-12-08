import { type Member, working } from '../team/roster'
import type { EntryRow } from './model'
/** The span of the day a timeline shows, in minutes from midnight, on whole hours. */
export interface Range {
  from: number
  to: number
}
/** Whole hours from the earliest start to the latest end of anyone's shift or entry. */
export function timelineRange(members: readonly Member[], entries: readonly EntryRow[]): Range {
  let from = Number.POSITIVE_INFINITY
  let to = Number.NEGATIVE_INFINITY
  for (const m of members) {
    const h = working(m)
    from = Math.min(from, h.startMin)
    to = Math.max(to, h.endMin)
  }
  for (const e of entries) {
    from = Math.min(from, e.startMin)
    to = Math.max(to, e.startMin + e.lengthMin)
  }
  if (!Number.isFinite(from) || !Number.isFinite(to)) return { from: 6 * 60, to: 18 * 60 }
  return {
    from: Math.max(0, Math.floor(from / 60) * 60),
    to: Math.min(24 * 60, Math.max(Math.ceil(to / 60) * 60, Math.floor(from / 60) * 60 + 60)),
  }
}
/** Where a minute sits across the range, as a percentage. */
export const percent = (min: number, range: Range): number =>
  ((min - range.from) / (range.to - range.from)) * 100
/** The hour marks along the top. */
export function hourMarks(range: Range): number[] {
  const out: number[] = []
  for (let m = range.from; m <= range.to; m += 60) out.push(m)
  return out
}
/** A dragged time: to the nearest 5 minutes, and kept inside the range. */
export function dragTo(startMin: number, deltaMin: number, lengthMin: number, range: Range) {
  const snapped = Math.round((startMin + deltaMin) / 5) * 5
  return Math.min(Math.max(snapped, range.from), range.to - lengthMin)
}
/** Everyone in the order they arrive, then by name. */
export function byArrival(members: readonly Member[]): Member[] {
  return [...members].sort(
    (a, b) => working(a).startMin - working(b).startMin || a.name.localeCompare(b.name),
  )
}
