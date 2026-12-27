import type { PasteRow } from '@flexhub/shared'
import { topCenter, toStored } from '../centers'
import type { Member } from '../roster'
import type { KnownPerson } from './plan'

export interface PastePlanItem {
  row: PasteRow
  /** The person this row is, when they are already known (by employee ID). */
  personId: string | null
  /** The shift already on the day that this row is, when there is one. */
  memberId: string | null
  /** new: not on the day yet. update: there, with different hours, badges or work center. same: nothing to change. */
  status: 'new' | 'update' | 'same'
  selected: boolean
}
const sameBadges = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && [...a].sort().join() === [...b].sort().join()
/**
 * Compares the pasted grid with what the day already holds, so pasting twice changes nothing. A
 * person can have more than one shift on a day; a row is the shift in the same work center, and a
 * row in another center is a shift of its own.
 */
export function planPaste(
  rows: readonly PasteRow[],
  people: readonly KnownPerson[],
  onDay: readonly Member[],
): PastePlanItem[] {
  const byEmployee = new Map(people.filter((p) => p.employeeId).map((p) => [p.employeeId, p.id]))
  const taken = new Set<string>()
  const matches = new Map<PasteRow, Member>()
  const known = (row: PasteRow) => byEmployee.get(row.employeeId) ?? null
  // First each row finds the shift it is in the same work center.
  for (const row of rows) {
    const personId = known(row)
    const member = personId
      ? onDay.find(
          (m) =>
            m.personId === personId &&
            !taken.has(m.id) &&
            topCenter(m.workCenter) === topCenter(row.center),
        )
      : undefined
    if (member) {
      taken.add(member.id)
      matches.set(row, member)
    }
  }
  // Then a row whose person is on the day in another work center is that shift moved, not a second
  // shift: the grid is right about where they work today. The nearest start is the one it moves.
  for (const row of rows) {
    const personId = known(row)
    if (!personId || matches.has(row)) continue
    const member = onDay
      .filter((m) => m.personId === personId && !taken.has(m.id))
      .sort((a, b) => Math.abs(a.startMin - row.startMin) - Math.abs(b.startMin - row.startMin))[0]
    if (member) {
      taken.add(member.id)
      matches.set(row, member)
    }
  }
  return rows.map((row) => {
    const personId = known(row)
    const member = matches.get(row)
    const unchanged =
      member &&
      member.startMin === row.startMin &&
      member.endMin === row.endMin &&
      member.isTl === row.isTl &&
      toStored(member.workCenter) === toStored(row.center) &&
      sameBadges(member.badges, row.badges)
    return {
      row,
      personId,
      memberId: member?.id ?? null,
      status: unchanged ? 'same' : member ? 'update' : 'new',
      selected: true,
    } satisfies PastePlanItem
  })
}
/** Work centers in the paste that the list does not have yet, each after the one it is inside. */
export function missingCenters(rows: readonly PasteRow[], list: readonly string[]): string[] {
  const have = new Set(list)
  const out: string[] = []
  for (const r of rows) {
    const parts = r.center.split(' › ')
    for (let i = 1; i <= parts.length; i++) {
      const name = parts.slice(0, i).join(' › ')
      if (!have.has(name)) {
        have.add(name)
        out.push(name)
      }
    }
  }
  return out
}
