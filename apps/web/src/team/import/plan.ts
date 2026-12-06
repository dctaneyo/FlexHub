import type { ImportRow } from '@flexhub/shared'
import type { Member } from '../roster'

export interface PlanItem {
  row: ImportRow
  /** The person this row is, when they are already known (by employee ID). */
  personId: string | null
  /** The shift already on the day for that person, when there is one. */
  memberId: string | null
  /** new: not on the day yet. update: on the day with different times or badges. same: nothing to change. */
  status: 'new' | 'update' | 'same'
  /** Rows with warnings start unticked so a misread is never added without a look. */
  selected: boolean
}

export interface KnownPerson {
  id: string
  employeeId: string | null
}

const sameBadges = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((x, i) => x === b[i])

/** Compares the grid with what the day already holds, so importing twice changes nothing. */
export function planImport(
  rows: readonly ImportRow[],
  people: readonly KnownPerson[],
  onDay: readonly Member[],
  group = 'fulfillment',
): PlanItem[] {
  const byEmployee = new Map(people.filter((p) => p.employeeId).map((p) => [p.employeeId, p.id]))
  const shiftOf = new Map(onDay.map((m) => [m.personId, m]))
  return rows
    .filter((row) => row.group.toLowerCase() === group)
    .map((row) => {
      const personId = byEmployee.get(row.employeeId) ?? null
      const member = personId ? shiftOf.get(personId) : undefined
      const unchanged =
        member &&
        member.startMin === row.startMin &&
        member.endMin === row.endMin &&
        member.isTl === row.isTl &&
        sameBadges(member.badges, row.badges)
      return {
        row,
        personId,
        memberId: member?.id ?? null,
        status: unchanged ? 'same' : member ? 'update' : 'new',
        selected: row.warnings.length === 0,
      } satisfies PlanItem
    })
}

/** The other departments on the page, which are left out: "PRESENTATION (6), RECEIVE - REVERSE (2)". */
export function otherGroups(rows: readonly ImportRow[], group = 'fulfillment'): string {
  const counts = new Map<string, number>()
  for (const row of rows) {
    if (row.group.toLowerCase() === group) continue
    counts.set(row.group, (counts.get(row.group) ?? 0) + 1)
  }
  return [...counts].map(([name, n]) => `${name} (${n})`).join(', ')
}
