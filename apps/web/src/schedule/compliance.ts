import { DEFAULT_RULES, type Rules } from '@flexhub/shared'
import { EARLY_MINUTES } from '../batches/timer'
import { type Member, working } from '../team/roster'
import { type EntryRow, needs } from './model'
/** From 5 and three quarter hours into a shift, a meal not yet taken is a compliance problem. */
export const COMPLIANCE_AFTER_MIN = 345
/** The 6 hour mark, which is the time a tile and the banner name. */
export const MEAL_MARK_MIN = 360
export interface ComplianceItem {
  member: Member
  /** The 6 hour mark from the start of their shift, in minutes into the day. */
  markMin: number
}
/** Whether one person is past 5.75 hours into their shift with a meal still not taken. */
export function mealComplianceFor(
  member: Member,
  entries: readonly EntryRow[],
  nowMin: number | null,
  rules: Rules = DEFAULT_RULES,
): { markMin: number } | null {
  if (nowMin === null || member.isTl || member.callOut) return null
  const hours = working(member)
  if (nowMin < hours.startMin - EARLY_MINUTES || nowMin >= hours.endMin) return null
  if (nowMin < hours.startMin + COMPLIANCE_AFTER_MIN) return null
  // A meal not taken, or no meal on the schedule at all for someone who needs one: either way it is
  // owed. Nothing is written to find that out.
  const meals = entries.filter((e) => e.shiftId === member.id && e.kind === 'meal')
  const owes =
    meals.some((e) => e.takenAt === null) || (meals.length === 0 && needs(member, rules).meal)
  return owes ? { markMin: hours.startMin + MEAL_MARK_MIN } : null
}
/** Everyone in that position right now, whose 6 hour mark comes first first. */
export function mealCompliance(
  members: readonly Member[],
  entries: readonly EntryRow[],
  nowMin: number | null,
  rules: Rules = DEFAULT_RULES,
): ComplianceItem[] {
  const out: ComplianceItem[] = []
  for (const member of members) {
    const c = mealComplianceFor(member, entries, nowMin, rules)
    if (c) out.push({ member, markMin: c.markMin })
  }
  return out.sort((a, b) => a.markMin - b.markMin || a.member.name.localeCompare(b.member.name))
}
