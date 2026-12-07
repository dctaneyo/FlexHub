import { DEFAULT_RULES, type Rules } from '@flexhub/shared'
import { type Member, working } from '../team/roster'
import type { EntryRow } from './model'

export interface DueItem {
  entry: EntryRow
  member: Member
  /** Minutes past the planned start. Zero or less means it is still to come. */
  lateBy: number
  /** For a meal: how long until they must have started it, or negative once past. Null for a break. */
  mealDeadlineIn: number | null
}
export interface DueNow {
  /** At or past their planned time and not yet taken, most overdue first. */
  due: DueItem[]
  /** Planned for the next half hour. */
  soon: DueItem[]
  taken: number
  total: number
}

const SOON_MIN = 30

/**
 * What needs doing about breaks and meals right now, for someone on the floor: who is due, who is
 * late, and who is coming up. Only people who are in the building count: not yet arrived, already
 * gone, called out or in a team lead's place do not.
 */
export function dueNow(
  members: readonly Member[],
  entries: readonly EntryRow[],
  nowMin: number,
  rules: Rules = DEFAULT_RULES,
): DueNow {
  const byId = new Map(members.map((m) => [m.id, m]))
  const due: DueItem[] = []
  const soon: DueItem[] = []
  let taken = 0
  let total = 0
  for (const entry of entries) {
    const member = byId.get(entry.shiftId)
    if (!member || member.callOut || member.isTl) continue
    total++
    if (entry.takenAt !== null) {
      taken++
      continue
    }
    const hours = working(member)
    if (nowMin < hours.startMin - 15 || nowMin >= hours.endMin) continue
    const lateBy = nowMin - entry.startMin
    const item: DueItem = {
      entry,
      member,
      lateBy,
      mealDeadlineIn: entry.kind === 'meal' ? hours.startMin + rules.meal.latest - nowMin : null,
    }
    if (lateBy >= 0) due.push(item)
    else if (-lateBy <= SOON_MIN) soon.push(item)
  }
  const byTime = (a: DueItem, b: DueItem) =>
    a.entry.startMin - b.entry.startMin || a.member.name.localeCompare(b.member.name)
  return { due: due.sort(byTime), soon: soon.sort(byTime), taken, total }
}

/** How a late entry reads: "due now", "12 min late". */
export const lateText = (lateBy: number): string =>
  lateBy <= 0
    ? 'due now'
    : lateBy < 60
      ? `${lateBy} min late`
      : `${Math.floor(lateBy / 60)}h ${lateBy % 60} min late`

export interface AwayItem {
  entry: EntryRow
  member: Member
  /** When they went, in epoch milliseconds. */
  since: number
  /** When they are due back, by the planned length of the break or meal. */
  backBy: number
}

/**
 * Who is off the floor right now: started a break or meal and not yet past its length. Someone
 * counts as away until they are marked back, or until the time they were due back.
 */
export function awayNow(
  members: readonly Member[],
  entries: readonly EntryRow[],
  now: number,
): AwayItem[] {
  const byId = new Map(members.map((m) => [m.id, m]))
  const away: AwayItem[] = []
  for (const entry of entries) {
    const member = byId.get(entry.shiftId)
    if (!member || entry.takenAt === null || entry.returnedAt != null) continue
    const backBy = entry.takenAt + entry.lengthMin * 60_000
    // A screen's clock can lag a few seconds behind a tap, so "just started" still counts.
    if (now < backBy) away.push({ entry, member, since: entry.takenAt, backBy })
  }
  return away.sort((a, b) => a.since - b.since)
}
