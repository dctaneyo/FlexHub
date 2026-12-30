import {
  DEFAULT_LIMITS,
  elapsedMs,
  type Limits,
  statusOf,
  type TimerStatus,
} from '../batches/timer'
import type { Note } from '../notes/model'
import type { StoredRow } from '../sync/db'

export interface ProfileShift {
  id: string
  date: string
  startMin: number
  endMin: number
  isTl: boolean
  callOut: boolean
  sfs: boolean
  training: boolean
  arrivedMin: number | null
  leftMin: number | null
}
export interface ProfileBatch {
  id: string
  date: string
  startedAt: number
  ms: number
  status: TimerStatus
}
export interface ProfileDay {
  date: string
  count: number
  averageMs: number
  over: number
}
export interface Profile {
  person: { id: string; gridName: string; preferredName: string; employeeId: string }
  /** Notes about this person from any day, newest first. */
  notes: Note[]
  /** Their shifts, newest first. */
  shifts: ProfileShift[]
  batches: {
    count: number
    averageMs: number | null
    fastestMs: number | null
    slowestMs: number | null
    over: number
    /** One line per day they timed a batch, newest first. */
    days: ProfileDay[]
    /** Their most recent batches, newest first. */
    recent: ProfileBatch[]
  }
}

const text = (v: unknown) => (typeof v === 'string' ? v : '')
const number = (v: unknown) => (typeof v === 'number' ? v : null)

/**
 * Everything on record about one person, across every day: their shifts, the notes written about
 * them, and how their batches have gone. Batches still running are left out, since they have no
 * length yet.
 */
export function profileFor(args: {
  personId: string
  people: readonly StoredRow[]
  dayTms: readonly StoredRow[]
  days: readonly StoredRow[]
  batchRows: readonly StoredRow[]
  notes: readonly Note[]
  limits?: Limits
  recentCount?: number
}): Profile | null {
  const { personId, limits = DEFAULT_LIMITS, recentCount = 12 } = args
  const row = args.people.find((p) => p.id === personId)
  if (!row) return null
  const dates = new Map(args.days.map((d) => [d.id, text(d.fields.date)]))
  const mine = args.dayTms.filter((t) => t.fields.personId === personId)
  const dateOfShift = new Map(mine.map((t) => [t.id, dates.get(text(t.fields.dayId)) ?? '']))

  const shifts = mine
    .map(
      (t): ProfileShift => ({
        id: t.id,
        date: dateOfShift.get(t.id) ?? '',
        startMin: number(t.fields.startMin) ?? 0,
        endMin: number(t.fields.endMin) ?? 0,
        isTl: t.fields.isTl === true,
        callOut: t.fields.callOut === true,
        sfs: t.fields.sfs === true,
        training: t.fields.training === true,
        arrivedMin: number(t.fields.arrivedMin),
        leftMin: number(t.fields.leftMin),
      }),
    )
    .filter((s) => s.date !== '')
    .sort((a, b) => b.date.localeCompare(a.date))

  const finished = args.batchRows
    .filter(
      (b) => dateOfShift.has(text(b.fields.dayTmId)) && typeof b.fields.stoppedAt === 'number',
    )
    .map((b): ProfileBatch => {
      const startedAt = Number(b.fields.startedAt)
      const ms = elapsedMs({ startedAt, stoppedAt: Number(b.fields.stoppedAt) }, 0)
      return {
        id: b.id,
        date: dateOfShift.get(text(b.fields.dayTmId)) ?? '',
        startedAt,
        ms,
        status: statusOf(ms, limits),
      }
    })
    .sort((a, b) => b.startedAt - a.startedAt)

  const perDay = new Map<string, ProfileBatch[]>()
  for (const b of finished) perDay.set(b.date, [...(perDay.get(b.date) ?? []), b])
  const days = [...perDay]
    .map(
      ([date, list]): ProfileDay => ({
        date,
        count: list.length,
        averageMs: list.reduce((sum, b) => sum + b.ms, 0) / list.length,
        over: list.filter((b) => b.status === 'over').length,
      }),
    )
    .sort((a, b) => b.date.localeCompare(a.date))

  const lengths = finished.map((b) => b.ms)
  return {
    person: {
      id: row.id,
      gridName: text(row.fields.gridName),
      preferredName: text(row.fields.preferredName),
      employeeId: text(row.fields.employeeId),
    },
    notes: args.notes
      .filter((n) => n.people.includes(personId))
      .sort((a, b) => b.createdAt - a.createdAt),
    shifts,
    batches: {
      count: finished.length,
      averageMs: lengths.length === 0 ? null : lengths.reduce((a, b) => a + b, 0) / lengths.length,
      fastestMs: lengths.length === 0 ? null : Math.min(...lengths),
      slowestMs: lengths.length === 0 ? null : Math.max(...lengths),
      over: finished.filter((b) => b.status === 'over').length,
      days,
      recent: finished.slice(0, recentCount),
    },
  }
}
