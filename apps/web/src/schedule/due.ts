import type { Member } from '../team/roster'
import type { EntryRow } from './model'

/** Planned this long ago and still not taken: no longer "due", more likely missed. */
export const MISSED_MIN = 60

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
