import { DEFAULT_RULES, type Rules } from '@flexhub/shared'
import { EARLY_MINUTES } from '../batches/timer'
import { type Member, working } from '../team/roster'
import { MISSED_MIN } from './due'
import { type EntryRow, isDone, needs } from './model'
/** A missed break is cleared once their next meal is this close, or already due. */
export const MEAL_WITHIN_MIN = 60
/**
 * Breaks to mark as missed without asking anyone. A break planned an hour or more ago and never
 * marked was most likely taken and forgotten; once their meal is within the hour there is nothing
 * left to ask, so it stops being a question. Meals are never cleared this way.
 */
export function missedBreaksToClear(
  members: readonly Member[],
  entries: readonly EntryRow[],
  nowMin: number,
): EntryRow[] {
  const out: EntryRow[] = []
  for (const member of members) {
    if (member.isTl || member.callOut) continue
    const hours = working(member)
    if (nowMin < hours.startMin - EARLY_MINUTES || nowMin >= hours.endMin) continue
    const open = entries.filter((e) => e.shiftId === member.id && !isDone(e))
    const mealSoon = open.some((e) => e.kind === 'meal' && e.startMin - nowMin <= MEAL_WITHIN_MIN)
    if (!mealSoon) continue
    for (const e of open) if (e.kind === 'break' && nowMin - e.startMin >= MISSED_MIN) out.push(e)
  }
  return out
}
/**
 * People who owe a meal but have none on the schedule, such as when the day was never built or the
 * entry was removed. From the earliest a meal may start, one is added so it can be sent, marked and
 * flagged like any other; a meal is never optional, so it must not depend on the schedule existing.
 */
export function mealsToAdd(
  members: readonly Member[],
  entries: readonly EntryRow[],
  nowMin: number,
  rules: Rules = DEFAULT_RULES,
): { member: Member; startMin: number }[] {
  const out: { member: Member; startMin: number }[] = []
  for (const member of members) {
    if (!needs(member, rules).meal) continue
    const hours = working(member)
    if (nowMin < hours.startMin + rules.meal.earliest || nowMin >= hours.endMin) continue
    if (entries.some((e) => e.shiftId === member.id && e.kind === 'meal')) continue
    out.push({ member, startMin: hours.startMin + rules.meal.latest })
  }
  return out
}
