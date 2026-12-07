import { formatTime } from '../design/time'
import { awayNow, MISSED_MIN } from '../schedule/due'
import { type EntryRow, isDone } from '../schedule/model'
import { type Member, working } from '../team/roster'
import { minuteOfDay } from './log'
/** How far ahead a tile mentions what is coming. */
export const HEADS_UP_MIN = 30
export interface TileLine {
  /** `away` and `due` are about now; `soon` and `ends` are heads-ups; `missed` is a question. */
  kind: 'away' | 'due' | 'soon' | 'ends' | 'missed'
  text: string
}
export interface FloorInfo {
  /** The one thing a tile says besides the name, or null when nothing needs saying. */
  line: TileLine | null
  /** The break or meal they have not had yet that comes first and is not long past. */
  next: EntryRow | null
  /** Planned an hour or more ago and never marked: asked about, not alarmed about. */
  missed: EntryRow[]
  /** The break or meal they are out on now, if any. */
  away: EntryRow | null
  /** All their breaks and meals, in time order, for the menu to list. */
  entries: EntryRow[]
  /** When their shift ends, in minutes. */
  endMin: number
}
const word = (kind: 'break' | 'meal') => (kind === 'break' ? 'Break' : 'Meal')
const byTime = (a: EntryRow, b: EntryRow) => a.startMin - b.startMin || a.kind.localeCompare(b.kind)
/**
 * What a team member's tile says. The most pressing thing wins: out on a break or meal, then one
 * that is due, then one coming within half an hour, then a shift that ends within half an hour,
 * then one that looks missed. Quiet when none of those apply.
 */
export function floorInfo(
  member: Member,
  entries: readonly EntryRow[],
  nowMin: number | null,
  nowMs: number,
): FloorInfo {
  const mine = entries.filter((e) => e.shiftId === member.id).sort(byTime)
  const open = mine.filter((e) => !isDone(e))
  const lateBy = (e: EntryRow) => (nowMin === null ? -1 : nowMin - e.startMin)
  const missed = open.filter((e) => lateBy(e) >= MISSED_MIN)
  const next = open.find((e) => lateBy(e) < MISSED_MIN) ?? null
  const out = awayNow([member], mine, nowMs)[0]
  const endMin = working(member).endMin
  const base = { next, missed, away: out?.entry ?? null, entries: mine, endMin }
  if (out)
    return {
      ...base,
      line: {
        kind: 'away',
        text: `On ${out.entry.kind}, back ${formatTime(minuteOfDay(out.backBy))}`,
      },
    }
  if (nowMin === null) return { ...base, line: null }
  if (next) {
    const until = next.startMin - nowMin
    if (until <= 0) return { ...base, line: { kind: 'due', text: `${word(next.kind)} due` } }
    if (until <= HEADS_UP_MIN)
      return {
        ...base,
        line: { kind: 'soon', text: `${word(next.kind)} soon @ ${formatTime(next.startMin)}` },
      }
  }
  if (endMin - nowMin > 0 && endMin - nowMin <= HEADS_UP_MIN)
    return { ...base, line: { kind: 'ends', text: `Shift ends @ ${formatTime(endMin)}` } }
  const stale = missed[0]
  if (stale) return { ...base, line: { kind: 'missed', text: `${word(stale.kind)} missed?` } }
  return { ...base, line: null }
}
