import { displayName, type NamedPerson } from '@flexhub/shared'
import type { StoredRow } from '../sync/db'

export interface Member {
  /** The row for this team member on this day. */
  id: string
  personId: string
  gridName: string
  preferredName: string
  employeeId: string
  /** What the schedule shows: the preferred or first name, plus a last initial if two share it. */
  name: string
  startMin: number
  endMin: number
  badges: string[]
  isTl: boolean
  callOut: boolean
  /** On the SFS team. A standing role of the person, so it carries from day to day. */
  sfs: boolean
  /** In Workday training today, so not on the floor. */
  training: boolean
  /** The day shift row of the team member they take breaks and meals with, if any. */
  partnerId: string | null
}

const text = (value: unknown) => (typeof value === 'string' ? value : '')

/** Everyone working on one day, earliest start first, with the names the schedule will show. */
export function rosterFor(
  dayId: string | null,
  people: readonly StoredRow[],
  dayTms: readonly StoredRow[],
): Member[] {
  if (!dayId) return []
  const byId = new Map(people.map((p) => [p.id, p]))
  const entries = dayTms
    .filter((row) => row.fields.dayId === dayId)
    .map((row) => {
      const person = byId.get(text(row.fields.personId))
      const named: NamedPerson = {
        id: text(row.fields.personId),
        gridName: text(person?.fields.gridName),
        preferredName: text(person?.fields.preferredName),
        employeeId: text(person?.fields.employeeId),
      }
      return { row, named }
    })
  const roster = entries.map((e) => e.named)
  const shiftIds = new Set(entries.map((e) => e.row.id))
  return entries
    .map(({ row, named }) => ({
      id: row.id,
      personId: named.id,
      gridName: named.gridName,
      preferredName: text(named.preferredName),
      employeeId: text(named.employeeId),
      name: displayName(named, roster) || 'Unnamed',
      startMin: Number(row.fields.startMin ?? 0),
      endMin: Number(row.fields.endMin ?? 0),
      badges: Array.isArray(row.fields.badges) ? (row.fields.badges as string[]) : [],
      isTl: row.fields.isTl === true,
      callOut: row.fields.callOut === true,
      sfs: byId.get(named.id)?.fields.sfs === true,
      training: row.fields.training === true,
      // A link to someone who is no longer on the day is no link.
      partnerId:
        typeof row.fields.partnerId === 'string' && shiftIds.has(row.fields.partnerId)
          ? row.fields.partnerId
          : null,
    }))
    .sort((a, b) => a.startMin - b.startMin || a.name.localeCompare(b.name))
}

export function summary(members: readonly Member[]): string {
  const out = members.filter((m) => m.callOut).length
  const working = members.length - out
  const base = `${working} working`
  return out > 0 ? `${base}, ${out} called out` : base
}

/** "ODTM, se ,, TL" becomes ["ODTM", "SE", "TL"]. */
export function parseBadges(input: string): string[] {
  const seen = new Set<string>()
  for (const part of input.split(/[,\n]/)) {
    const badge = part.trim().toUpperCase().slice(0, 12)
    if (badge) seen.add(badge)
  }
  return [...seen].slice(0, 12)
}

export interface MemberForm {
  gridName: string
  preferredName: string
  employeeId: string
  startMin: number | null
  endMin: number | null
  badges: string
  isTl: boolean
  callOut: boolean
  sfs: boolean
  training: boolean
  /** The day shift row of the partner, or null. */
  partnerId: string | null
}
export type MemberErrors = Partial<
  Record<'gridName' | 'employeeId' | 'startMin' | 'endMin', string>
>

/**
 * What is wrong with a form, if anything. `others` are the people other than the one being edited,
 * so an ID that already belongs to someone else is caught here rather than rejected by the server.
 */
export function validateMember(form: MemberForm, others: readonly NamedPerson[]): MemberErrors {
  const errors: MemberErrors = {}
  if (form.gridName.trim() === '') errors.gridName = 'Enter a name.'
  const id = form.employeeId.trim()
  if (id !== '' && !/^\d{4}$/.test(id)) errors.employeeId = 'The ID is 4 digits.'
  else if (id !== '' && others.some((p) => p.employeeId === id))
    errors.employeeId = 'Someone else already has that ID.'
  if (form.startMin === null) errors.startMin = 'Choose a start time.'
  if (form.endMin === null) errors.endMin = 'Choose an end time.'
  else if (form.startMin !== null && form.endMin <= form.startMin)
    errors.endMin = 'The shift must end after it starts.'
  return errors
}
