import { displayName, type NamedPerson } from '@flexhub/shared'
import type { StoredRow } from '../sync/db'
import { toStored } from './centers'
import { parseSupport, type SupportStint } from './support'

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
  /** On the SFS team today. It is chosen day by day and does not carry over. */
  sfs: boolean
  /** In Workday training today, so not on the floor. */
  training: boolean
  /** When they actually arrived, if that differs from the grid. */
  arrivedMin: number | null
  /** When they actually leave or left, if that differs from the grid. */
  leftMin: number | null
  /** The day shift row of the team member they take breaks and meals with, if any. */
  partnerId: string | null
  /** The work center they work in today. Empty or missing means Fulfillment. */
  workCenter?: string | null
  /** Where they usually work, from their profile. Empty or missing means Fulfillment. */
  homeCenter?: string | null
  /**
   * Brought in to help Fulfillment today, from another work center. People added by hand are
   * helping unless that was undone; people read from the grid are not until they are brought in.
   */
  helping?: boolean
  /** Trained to work in Fulfillment, from their profile. */
  trained?: boolean
  /** Times today they went to support another work center, oldest first. */
  support?: SupportStint[]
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
      const home = person?.fields.homeCenter
      return {
        row,
        named,
        home: typeof home === 'string' ? home : null,
        trained: person?.fields.fulfillmentTrained === true,
      }
    })
  // Someone with two shifts on the day is one person, so they are not told apart from themselves.
  const roster = [...new Map(entries.map((e) => [e.named.id, e.named])).values()]
  const shiftIds = new Set(entries.map((e) => e.row.id))
  return entries
    .map(({ row, named, home, trained }) => ({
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
      sfs: row.fields.sfs === true,
      training: row.fields.training === true,
      workCenter: toStored(
        typeof row.fields.workCenter === 'string' ? row.fields.workCenter : null,
      ),
      homeCenter: toStored(home),
      helping:
        typeof row.fields.helping === 'boolean'
          ? row.fields.helping
          : row.fields.source === 'manual',
      trained: trained,
      support: parseSupport(row.fields.support),
      arrivedMin: typeof row.fields.arrivedMin === 'number' ? row.fields.arrivedMin : null,
      leftMin: typeof row.fields.leftMin === 'number' ? row.fields.leftMin : null,
      // A link to someone who is no longer on the day is no link.
      partnerId:
        typeof row.fields.partnerId === 'string' && shiftIds.has(row.fields.partnerId)
          ? row.fields.partnerId
          : null,
    }))
    .sort((a, b) => a.startMin - b.startMin || a.name.localeCompare(b.name))
}

/** The hours actually being worked: when they arrived and when they leave, else the grid's. */
export function working(m: Pick<Member, 'startMin' | 'endMin' | 'arrivedMin' | 'leftMin'>): {
  startMin: number
  endMin: number
} {
  return { startMin: m.arrivedMin ?? m.startMin, endMin: m.leftMin ?? m.endMin }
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
  /** The work center today. Null is Fulfillment. */
  workCenter: string | null
  /** Where they usually work. Null is Fulfillment. For someone new it is set from `workCenter`. */
  homeCenter: string | null
  /** When they actually arrived, if that differs from the grid. Null for as scheduled. */
  arrivedMin: number | null
  /** When they actually leave, if that differs from the grid. Null for as scheduled. */
  leftMin: number | null
}
export type MemberErrors = Partial<
  Record<'gridName' | 'employeeId' | 'startMin' | 'endMin' | 'arrivedMin' | 'leftMin', string>
>

/** What is wrong with a person's name and ID, if anything. The ID must be free for anyone else. */
export function validatePerson(
  form: Pick<MemberForm, 'gridName' | 'employeeId'>,
  others: readonly NamedPerson[],
): Pick<MemberErrors, 'gridName' | 'employeeId'> {
  const errors: Pick<MemberErrors, 'gridName' | 'employeeId'> = {}
  if (form.gridName.trim() === '') errors.gridName = 'Enter a name.'
  const id = form.employeeId.trim()
  if (id !== '' && !/^\d{4}$/.test(id)) errors.employeeId = 'The ID is 4 digits.'
  else if (id !== '' && others.some((p) => p.employeeId === id))
    errors.employeeId = 'Someone else already has that ID.'
  return errors
}
/** Arriving must come before leaving, whichever of the grid hours or the actual ones apply. */
export function validateHours(h: {
  startMin: number
  endMin: number
  arrivedMin: number | null
  leftMin: number | null
}): Partial<Record<'arrivedMin' | 'leftMin', string>> {
  const from = h.arrivedMin ?? h.startMin
  const to = h.leftMin ?? h.endMin
  if (to > from) return {}
  return h.leftMin !== null
    ? { leftMin: 'They must leave after they arrive.' }
    : { arrivedMin: 'They must arrive before the shift ends.' }
}
/**
 * What is wrong with a form, if anything. `others` are the people other than the one being edited,
 * so an ID that already belongs to someone else is caught here rather than rejected by the server.
 */
export function validateMember(form: MemberForm, others: readonly NamedPerson[]): MemberErrors {
  const errors: MemberErrors = {}
  if (form.gridName.trim() === '') errors.gridName = 'Enter a name.'
  // Adding someone by hand needs their ID, so they are never added twice.
  const id = form.employeeId.trim()
  if (id === '') errors.employeeId = 'Enter their 4-digit ID.'
  else if (!/^\d{4}$/.test(id)) errors.employeeId = 'The ID is 4 digits.'
  else if (others.some((p) => p.employeeId === id))
    errors.employeeId = 'Someone else already has that ID.'
  if (form.startMin === null) errors.startMin = 'Choose a start time.'
  if (form.endMin === null) errors.endMin = 'Choose an end time.'
  else if (form.startMin !== null && form.endMin <= form.startMin)
    errors.endMin = 'The shift must end after it starts.'
  // Actual hours must still make a shift: arriving before leaving.
  const from = form.arrivedMin ?? form.startMin
  const to = form.leftMin ?? form.endMin
  if (from !== null && to !== null && to <= from) {
    if (form.leftMin !== null) errors.leftMin = 'They must leave after they arrive.'
    else errors.arrivedMin = 'They must arrive before the shift ends.'
  }
  return errors
}
