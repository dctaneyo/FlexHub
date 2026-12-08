import { EARLY_MINUTES } from '../batches/timer'
import { type Member, working } from '../team/roster'
import { MISSED_MIN } from './due'
import { type EntryRow, isDone } from './model'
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
