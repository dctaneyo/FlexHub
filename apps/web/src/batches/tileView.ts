import type { Rules } from '@flexhub/shared'
import { formatRange, formatTime } from '../design/time'
import { MISSED_MIN } from '../schedule/due'
import { type EntryRow, needs } from '../schedule/model'
import { leafName } from '../team/centers'
import { type Member, working } from '../team/roster'
import { type FloorInfo, HEADS_UP_MIN } from './floor'
import { minuteOfDay } from './log'
/**
 * How one break or meal looks on a tile: coming, close (or due), a meal at risk of compliance, done,
 * a break whose time went by, not planned, or not needed. A break taken and one skipped come to the
 * same thing, since it is paid, so both are simply done. A break that was missed is the person's own
 * business and is only dimmed; a meal is policy, so it is the one that gets loud.
 */
export type PillState = 'coming' | 'soon' | 'risk' | 'taken' | 'lapsed' | 'add' | 'none'
export interface Slot {
  kind: 'break' | 'meal'
  state: PillState
  /** The planned time, or when it was taken; dashes when it is not needed. */
  time: string
}
/** What a tile shows: the shift, a line each for break and meal, and what it says when out. */
export interface TileView {
  /** The shift as a short range, 6a-2:30p. */
  range: string
  /** Break then meal. A pill is always there; one that is not needed has dashes for its time. */
  slots: Slot[]
  /** Instead of the lines, once the shift is over or cut short: "Early Out 1:15p". */
  note: string | null
  /** On a break or meal now, and when they are due back. */
  out: { kind: 'break' | 'meal'; time: string } | null
}
const NOT_NEEDED = '---'
function stateOf(e: EntryRow, info: FloorInfo, nowMin: number | null): PillState {
  if (e.takenAt !== null || (e.kind === 'break' && e.skippedAt != null)) return 'taken'
  if (nowMin === null) return 'coming'
  const late = nowMin - e.startMin
  if (e.kind === 'meal') {
    if (info.compliance) return 'risk'
    return info.mealAlert !== null || -late <= HEADS_UP_MIN ? 'soon' : 'coming'
  }
  // A break an hour past with nothing marked is only dimmed: it is theirs to take, and it is paid.
  if (late >= MISSED_MIN) return 'lapsed'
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
  /** Whether anyone has a break or meal yet. */
  built: boolean,
): TileView {
  const hours = working(member)
  const range = formatRange(hours.startMin, hours.endMin)
  const out =
    info.away && info.backMin !== null
      ? { kind: info.away.kind, time: formatTime(info.backMin) }
      : null
  const ended = info.line?.kind === 'ends' && /^(Early Out|Ended)/.test(info.line.label)
  if (ended) return { range, slots: [], note: info.line?.text ?? null, out }
  const need = needs(member, rules)
  // Helping from another work center: timed for batches, with no break or meal here. The tile says
  // where they are from instead of showing two empty pills.
  if (need.reason === 'other-center')
    return { range, slots: [], note: leafName(member.workCenter), out }
  const dashes: Slot[] = [
    { kind: 'break', state: 'none', time: NOT_NEEDED },
    { kind: 'meal', state: 'none', time: NOT_NEEDED },
  ]
  // Nothing to plan for them, or no schedule yet: the pills are there, with dashes for the time.
  if (need.reason || !built) return { range, slots: dashes, note: null, out }
  const slots: Slot[] = []
  for (const kind of ['break', 'meal'] as const) {
    if (!need[kind]) {
      slots.push({ kind, state: 'none', time: NOT_NEEDED })
      continue
    }
    const e = info.entries.find((x) => x.kind === kind)
    // A meal that is owed at 5.75 hours says by when, whether or not one is on the schedule.
    if (kind === 'meal' && info.compliance && !(e && e.takenAt !== null)) {
      slots.push({ kind, state: 'risk', time: `by ${formatTime(info.compliance.markMin)}` })
      continue
    }
    if (!e) {
      slots.push({ kind, state: 'add', time: '' })
      continue
    }
    const time = e.takenAt !== null ? formatTime(minuteOfDay(e.takenAt)) : formatTime(e.startMin)
    slots.push({ kind, state: stateOf(e, info, nowMin), time })
  }
  return { range, slots, note: null, out }
}
/** While a timer runs, only what is close: a break or meal that is due or near, or a meal at risk. */
export const closeSlots = (slots: readonly Slot[]): Slot[] =>
  slots.filter((s) => s.state === 'soon' || s.state === 'risk')
