import { formatTime } from '../design/time'
import { awayNow } from '../schedule/due'
import type { EntryRow } from '../schedule/model'
import { type Member, working } from '../team/roster'
import { minuteOfDay } from './log'
/** How far ahead a tile mentions what is coming. */
export const HEADS_UP_MIN = 30
export interface TileLine {
  /** `away` and `due` are about now; `soon` and `ends` are heads-ups. */
  kind: 'away' | 'due' | 'soon' | 'ends'
  text: string
}
export interface FloorInfo {
  /** The one thing a tile says besides the name, or null when nothing needs saying. */
  line: TileLine | null
  /** The break or meal they have not had yet that comes first, if any. */
  next: EntryRow | null
  /** The break or meal they are out on now, if any. */
  away: EntryRow | null
}
const word = (kind: 'break' | 'meal') => (kind === 'break' ? 'Break' : 'Meal')
/**
 * What a team member's tile says. The most pressing thing wins: out on a break or meal, then one
 * that is due, then one coming within half an hour, then a shift that ends within half an hour.
 * Quiet when none of those apply.
 */
export function floorInfo(
  member: Member,
  entries: readonly EntryRow[],
  nowMin: number | null,
  nowMs: number,
): FloorInfo {
  const mine = entries.filter((e) => e.shiftId === member.id)
  const next =
    mine
      .filter((e) => e.takenAt === null)
      .sort((a, b) => a.startMin - b.startMin || a.kind.localeCompare(b.kind))[0] ?? null
  const out = awayNow([member], mine, nowMs)[0]
  const away = out?.entry ?? null
  if (out)
    return {
      line: {
        kind: 'away',
        text: `On ${out.entry.kind}, back ${formatTime(minuteOfDay(out.backBy))}`,
      },
      next,
      away,
    }
  if (nowMin === null) return { line: null, next, away }
  if (next) {
    const until = next.startMin - nowMin
    if (until <= 0) return { line: { kind: 'due', text: `${word(next.kind)} due` }, next, away }
    if (until <= HEADS_UP_MIN)
      return {
        line: { kind: 'soon', text: `${word(next.kind)} soon @ ${formatTime(next.startMin)}` },
        next,
        away,
      }
  }
  const end = working(member).endMin
  if (end - nowMin > 0 && end - nowMin <= HEADS_UP_MIN)
    return { line: { kind: 'ends', text: `Shift ends @ ${formatTime(end)}` }, next, away }
  return { line: null, next, away }
}
