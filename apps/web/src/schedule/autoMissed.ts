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
/** Who has more than one meal on the day, by shift. */
export function shiftsWithTwoMeals(entries: readonly EntryRow[]): Map<string, EntryRow[]> {
  const by = new Map<string, EntryRow[]>()
  for (const e of entries)
    if (e.kind === 'meal') by.set(e.shiftId, [...(by.get(e.shiftId) ?? []), e])
  for (const [id, meals] of by) if (meals.length < 2) by.delete(id)
  return by
}
/**
 * The extra meals an earlier version made on its own, to take away. Those are recognized by their
 * id, which came from the person, and only taken away when the person has another meal and this one
 * was never taken. `owedId` gives the id the earlier version would have used for a shift.
 */
export function ownedExtras(
  entries: readonly EntryRow[],
  owedId: (shiftId: string) => string | undefined,
): string[] {
  const out: string[] = []
  for (const [shiftId, meals] of shiftsWithTwoMeals(entries)) {
    const extra = meals.find((e) => e.id === owedId(shiftId))
    if (extra && extra.takenAt === null) out.push(extra.id)
  }
  return out
}
