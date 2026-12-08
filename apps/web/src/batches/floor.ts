import { DEFAULT_RULES, type Rules } from '@flexhub/shared'
import { formatTime } from '../design/time'
import { awayNow, MISSED_MIN } from '../schedule/due'
import { type EntryRow, isDone } from '../schedule/model'
import { type Member, working } from '../team/roster'
import { minuteOfDay } from './log'
import { EARLY_MINUTES } from './timer'
/** How far ahead a tile mentions what is coming. */
export const HEADS_UP_MIN = 30
/** A meal this close, or past, makes its tile pulse. */
export const MEAL_PULSE_MIN = 15
/** A tile says when a shift ends, or starts, from this far ahead. */
export const SHIFT_HEADS_UP_MIN = 60
export interface TileLine {
  /** `away` and `due` are about now; `soon` and `ends` are heads-ups; `missed` is a question. */
  kind: 'away' | 'due' | 'soon' | 'ends' | 'missed' | 'starts'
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
  /**
   * How close an open meal is, counting the planned time or the latest it may start, whichever
   * comes first: `soon` within half an hour, `urgent` within 15 minutes or already past. Meals are
   * the one thing that must not be missed, so this speaks even while a timer runs.
   */
  mealAlert: 'soon' | 'urgent' | null
}
const word = (kind: 'break' | 'meal') => (kind === 'break' ? 'Break' : 'Meal')
const byTime = (a: EntryRow, b: EntryRow) => a.startMin - b.startMin || a.kind.localeCompare(b.kind)
function mealAlert(
  open: readonly EntryRow[],
  hours: { startMin: number; endMin: number },
  nowMin: number | null,
  rules: Rules,
): FloorInfo['mealAlert'] {
  // Only while they are in the building: not before they arrive, not after they have gone.
  if (nowMin === null || nowMin < hours.startMin - EARLY_MINUTES || nowMin >= hours.endMin)
    return null
  const deadlineIn = hours.startMin + rules.meal.latest - nowMin
  let closest = Number.POSITIVE_INFINITY
  for (const e of open)
    if (e.kind === 'meal') closest = Math.min(closest, e.startMin - nowMin, deadlineIn)
  if (closest <= MEAL_PULSE_MIN) return 'urgent'
  if (closest <= HEADS_UP_MIN) return 'soon'
  return null
}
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
  rules: Rules = DEFAULT_RULES,
): FloorInfo {
  const mine = entries.filter((e) => e.shiftId === member.id).sort(byTime)
  const open = mine.filter((e) => !isDone(e))
  const lateBy = (e: EntryRow) => (nowMin === null ? -1 : nowMin - e.startMin)
  const missed = open.filter((e) => lateBy(e) >= MISSED_MIN)
  const next = open.find((e) => lateBy(e) < MISSED_MIN) ?? null
  const out = awayNow([member], mine, nowMs)[0]
  const hours = working(member)
  const endMin = hours.endMin
  const base = {
    next,
    missed,
    away: out?.entry ?? null,
    entries: mine,
    endMin,
    mealAlert: mealAlert(open, hours, nowMin, rules),
  }
  if (out)
    return {
      ...base,
      line: {
        kind: 'away',
        text: `On ${out.entry.kind}, back ${formatTime(minuteOfDay(out.backBy))}`,
      },
    }
  if (nowMin === null) return { ...base, line: null }
  // Not here yet: say when they start, once that is within the hour.
  if (nowMin < hours.startMin - EARLY_MINUTES)
    return {
      ...base,
      line:
        hours.startMin - nowMin <= SHIFT_HEADS_UP_MIN
          ? { kind: 'starts', text: `Starts @ ${formatTime(hours.startMin)}` }
          : null,
    }
  // Still here after the shift ended, for example finishing a batch.
  if (nowMin >= endMin) {
    // Sent out early: their end is the minute that was set, and the tile says so.
    const early = member.leftMin !== null && member.leftMin < member.endMin
    return {
      ...base,
      line: {
        kind: 'ends',
        text: `${early ? 'Early Out' : 'Shift ended'} @ ${formatTime(endMin)}`,
      },
    }
  }
  if (next) {
    const until = next.startMin - nowMin
    if (until <= 0)
      return {
        ...base,
        line: { kind: 'due', text: `${word(next.kind)} due @ ${formatTime(next.startMin)}` },
      }
    if (until <= HEADS_UP_MIN)
      return {
        ...base,
        line: { kind: 'soon', text: `${word(next.kind)} soon @ ${formatTime(next.startMin)}` },
      }
  }
  if (endMin - nowMin > 0 && endMin - nowMin <= SHIFT_HEADS_UP_MIN)
    return { ...base, line: { kind: 'ends', text: `Shift ends @ ${formatTime(endMin)}` } }
  const stale = missed[0]
  if (stale)
    return {
      ...base,
      line: { kind: 'missed', text: `${word(stale.kind)} missed? @ ${formatTime(stale.startMin)}` },
    }
  return { ...base, line: null }
}
/** Where a person's tile sits on the floor. */
export type Band = 'leaving' | 'main' | 'arriving' | 'later'
/**
 * Going home within the hour (or already past the end, still timing), coming in within the hour,
 * on the floor as usual, or neither. Someone with a running timer is always on the floor.
 */
export function bandOf(member: Member, nowMin: number | null, timing: boolean): Band {
  if (nowMin === null) return 'main'
  const { startMin, endMin } = working(member)
  const here = timing || (nowMin >= startMin - EARLY_MINUTES && nowMin < endMin)
  if (here) return endMin - nowMin <= SHIFT_HEADS_UP_MIN ? 'leaving' : 'main'
  if (nowMin < startMin - EARLY_MINUTES && startMin - nowMin <= SHIFT_HEADS_UP_MIN)
    return 'arriving'
  return 'later'
}
