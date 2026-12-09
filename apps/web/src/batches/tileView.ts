import type { Rules } from '@flexhub/shared'
import { formatRange, formatTime } from '../design/time'
import { MISSED_MIN } from '../schedule/due'
import { type EntryRow, needs } from '../schedule/model'
import { type Member, working } from '../team/roster'
import { type FloorInfo, HEADS_UP_MIN } from './floor'
import { minuteOfDay } from './log'
/**
 * How one break or meal looks on a tile: coming, close (or due), done, skipped, long past, or not
 * planned at all.
 */
export type PillState = 'coming' | 'soon' | 'taken' | 'skipped' | 'missed' | 'add'
export interface Slot {
  kind: 'break' | 'meal'
  state: PillState
  /** The planned time, or when it was taken; empty when none is planned. */
  time: string
}
/** What a tile shows: the shift, a line each for break and meal, and what it says when out. */
export interface TileView {
  /** The shift as a short range, 6a-2:30p. */
  range: string
  /** Break then meal, whichever are needed. */
  slots: Slot[]
  /** A quiet line for what is not there: no meal needed, no schedule yet. */
  ghost: string | null
  /** Instead of the lines, once the shift is over or cut short: "Early Out 1:15p". */
  note: string | null
  /** On a break or meal now, and when they are due back. */
  out: { kind: 'break' | 'meal'; time: string } | null
}
const REASON_GHOST = {
  'team-lead': 'Not scheduled',
  'called-out': 'Called out',
  'self-scheduled': 'Schedules their own',
  'under-4-hours': 'No break or meal needed',
} as const
function stateOf(e: EntryRow, info: FloorInfo, nowMin: number | null): PillState {
  if (e.takenAt !== null) return 'taken'
  if (e.kind === 'break' && e.skippedAt != null) return 'skipped'
  if (nowMin === null) return 'coming'
  const late = nowMin - e.startMin
  if (late >= MISSED_MIN) return 'missed'
  if (e.kind === 'meal') return info.mealAlert !== null || -late <= HEADS_UP_MIN ? 'soon' : 'coming'
  return -late <= HEADS_UP_MIN ? 'soon' : 'coming'
}
/**
 * Everything a tile says besides the name, from the same facts the rest of the Floor uses. Every
 * tile has the same two lines whatever is in them, so a row never comes out ragged.
 */
export function tileView(
  member: Member,
  info: FloorInfo,
  nowMin: number | null,
  rules: Rules,
  /** Whether anyone has a break or meal yet, so a day with no schedule says so once, quietly. */
  built: boolean,
): TileView {
  const hours = working(member)
  const base = {
    range: formatRange(hours.startMin, hours.endMin),
    slots: [],
    ghost: null,
    note: null,
  }
  const out =
    info.away && info.backMin !== null
      ? { kind: info.away.kind, time: formatTime(info.backMin) }
      : null
  const ended = info.line?.kind === 'ends' && /^(Early Out|Ended)/.test(info.line.label)
  if (ended) return { ...base, note: info.line?.text ?? null, out }
  const need = needs(member, rules)
  if (need.reason) return { ...base, ghost: REASON_GHOST[need.reason], out }
  if (!built) return { ...base, ghost: 'No schedule yet', out }
  const slots: Slot[] = []
  for (const kind of ['break', 'meal'] as const) {
    if (!need[kind]) continue
    const e = info.entries.find((x) => x.kind === kind)
    if (!e) {
      slots.push({ kind, state: 'add', time: '' })
      continue
    }
    const time = e.takenAt !== null ? formatTime(minuteOfDay(e.takenAt)) : formatTime(e.startMin)
    slots.push({ kind, state: stateOf(e, info, nowMin), time })
  }
  return { ...base, slots, ghost: need.meal ? null : 'No meal needed', out }
}
/** While a timer runs, only what is close: a break or meal that is due, near or long past. */
export const closeSlots = (slots: readonly Slot[]): Slot[] =>
  slots.filter((s) => s.state === 'soon' || s.state === 'missed')
