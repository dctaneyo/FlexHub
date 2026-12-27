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
/** A break or meal on the shift strip, where it sits in the day and how it stands. */
export interface StripMark {
  kind: 'break' | 'meal'
  /** `out` while they are on it now. */
  state: PillState | 'out'
  /** When it starts, or when it was actually taken, in minutes into the day. */
  startMin: number
  lengthMin: number
}
/**
 * The one thing a tile says under the name: what comes next, with a word or two under it. Only
 * the next thing, so the tile reads at a glance; the rest of the day is on the strip.
 */
export interface TileNext {
  /** "Break 9:45a", "Back 9:55a", "Meal by 12:00p", or empty when there is nothing to say. */
  text: string
  /** Under it, quiet: "in 5 min", "On break", "Break done". */
  sub: string
  /** A break whose time went by unmarked: never worded, only its time struck through. */
  struck?: boolean
  /** How the tile shows it: close is outlined, risk is red, out is striped, arriving is quiet. */
  tone: 'soon' | 'risk' | 'out' | 'arriving' | 'lapsed' | null
}
/** What a tile shows: the shift, a line each for break and meal, and what it says when out. */
export interface TileView {
  /** The shift as a short range, 6a-2:30p. */
  range: string
  /** The shift in minutes into the day, for the strip. */
  startMin: number
  endMin: number
  /** Their breaks and meals on the strip, in time order. */
  marks: StripMark[]
  /** What comes next, the one line under the name. */
  next: TileNext
  /** Break then meal. A pill is always there; one that is not needed has dashes for its time. */
  slots: Slot[]
  /** Instead of the lines, once the shift is over or cut short: "Early Out 1:15p". */
  note: string | null
  /** On a break or meal now, and when they are due back. */
  out: { kind: 'break' | 'meal'; time: string } | null
}
const NOT_NEEDED = '---'
const kindWord = (kind: 'break' | 'meal') => (kind === 'break' ? 'Break' : 'Meal')
/** "in 5 min", "now" or "10 min late", only within the hour and only today. */
export function untilWords(atMin: number, nowMin: number | null): string {
  if (nowMin === null) return ''
  const d = atMin - nowMin
  if (d > 60) return ''
  if (d > 0) return `in ${d} min`
  if (d === 0) return 'now'
  return `${-d} min late`
}
const NOTHING: TileNext = { text: '', sub: '', tone: null }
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
  const marks: StripMark[] = info.entries.map((e) => ({
    kind: e.kind,
    state: info.away?.id === e.id ? 'out' : stateOf(e, info, nowMin),
    startMin: e.takenAt !== null ? minuteOfDay(e.takenAt) : e.startMin,
    lengthMin: e.lengthMin,
  }))
  const base = { range, startMin: hours.startMin, endMin: hours.endMin, marks, out }
  const away: TileNext | null = out
    ? { text: `Back ${out.time}`, sub: out.kind === 'break' ? 'On break' : 'On meal', tone: 'out' }
    : null
  const ended = info.line?.kind === 'ends' && /^(Early Out|Ended)/.test(info.line.label)
  if (ended) {
    const note = info.line?.text ?? null
    return { ...base, slots: [], note, next: away ?? { text: note ?? '', sub: '', tone: null } }
  }
  const need = needs(member, rules)
  // Helping from another work center: timed for batches, with no break or meal here. The tile says
  // where they are from instead of showing two empty pills.
  if (need.reason === 'other-center') {
    const note = leafName(member.workCenter)
    return { ...base, slots: [], note, next: away ?? { text: note, sub: 'Helping', tone: null } }
  }
  const arriving: TileNext | null =
    info.line?.kind === 'starts' ? { text: info.line.text, sub: '', tone: 'arriving' } : null
  const dashes: Slot[] = [
    { kind: 'break', state: 'none', time: NOT_NEEDED },
    { kind: 'meal', state: 'none', time: NOT_NEEDED },
  ]
  // Nothing to plan for them, or no schedule yet: the pills are there, with dashes for the time.
  if (need.reason || !built)
    return { ...base, slots: dashes, note: null, next: away ?? arriving ?? NOTHING }
  const slots: Slot[] = []
  const at = new Map<'break' | 'meal', number>()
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
    at.set(kind, e.startMin)
    slots.push({ kind, state: stateOf(e, info, nowMin), time })
  }
  return { ...base, slots, note: null, next: away ?? arriving ?? nextOf(slots, at, nowMin) }
}
/**
 * The one slot that matters most now: a meal at risk, then one that is close (the meal first), then
 * the earliest still coming, then one not planned, then a break that went by. Otherwise what is done.
 */
function nextOf(
  slots: readonly Slot[],
  at: ReadonlyMap<'break' | 'meal', number>,
  nowMin: number | null,
): TileNext {
  const say = (x: Slot) => `${kindWord(x.kind)} ${x.time}`
  const risk = slots.find((x) => x.state === 'risk')
  if (risk) return { text: say(risk), sub: 'Meal compliance', tone: 'risk' }
  const soon = slots
    .filter((x) => x.state === 'soon')
    .sort((a, b) => (a.kind === 'meal' ? -1 : b.kind === 'meal' ? 1 : 0))[0]
  if (soon)
    return { text: say(soon), sub: untilWords(at.get(soon.kind) ?? 0, nowMin), tone: 'soon' }
  const done = slots.filter((x) => x.state === 'taken')
  const lapsed = slots.find((x) => x.state === 'lapsed')
  const coming = slots
    .filter((x) => x.state === 'coming')
    .sort((a, b) => (at.get(a.kind) ?? 0) - (at.get(b.kind) ?? 0))[0]
  if (coming) {
    const until = untilWords(at.get(coming.kind) ?? 0, nowMin)
    if (!until && lapsed) return { text: say(coming), sub: say(lapsed), struck: true, tone: null }
    const sub = until || (done[0] ? `${kindWord(done[0].kind)} done` : '')
    return { text: say(coming), sub, tone: null }
  }
  const add = slots.find((x) => x.state === 'add')
  if (add) return { text: `${kindWord(add.kind)} not planned`, sub: '', tone: null }
  if (lapsed) return { text: say(lapsed), sub: '', tone: 'lapsed' }
  if (done.length === 2) return { text: 'Break and meal done', sub: '', tone: null }
  if (done[0]) return { text: `${kindWord(done[0].kind)} done`, sub: '', tone: null }
  return NOTHING
}
/** While a timer runs, only what is close: a break or meal that is due or near, or a meal at risk. */
export const closeSlots = (slots: readonly Slot[]): Slot[] =>
  slots.filter((s) => s.state === 'soon' || s.state === 'risk')
