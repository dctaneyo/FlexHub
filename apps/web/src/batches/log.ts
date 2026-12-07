import type { Member } from '../team/roster'
import {
  type Batch,
  DEFAULT_LIMITS,
  elapsedMs,
  type Limits,
  statusOf,
  type TimerStatus,
} from './timer'

export interface LogEntry {
  id: string
  /** 1 for their first batch of the day, 2 for the next, and so on. */
  number: number
  startedAt: number
  stoppedAt: number | null
  ms: number
  status: TimerStatus
  running: boolean
}
export interface LogRow {
  member: Member
  entries: LogEntry[]
  /** Finished batches only. */
  finished: number
  /** The average of the finished batches, or null when none has finished. */
  averageMs: number | null
}
export interface Log {
  rows: LogRow[]
  finished: number
  averageMs: number | null
  /** Finished batches that took longer than 30 minutes. */
  over: number
}

const average = (values: readonly number[]) =>
  values.length === 0 ? null : values.reduce((a, b) => a + b, 0) / values.length

/**
 * Every batch of the day, grouped by team member in roster order, each member's batches in the
 * order they began. A batch that is still running is shown but does not count toward averages
 * or totals, since it has no length yet.
 */
export function buildLog(
  members: readonly Member[],
  byMember: ReadonlyMap<string, Batch[]>,
  now: number,
  limits: Limits = DEFAULT_LIMITS,
): Log {
  const rows: LogRow[] = []
  const all: number[] = []
  let over = 0
  for (const member of members) {
    const mine = [...(byMember.get(member.id) ?? [])].sort((a, b) => a.startedAt - b.startedAt)
    if (mine.length === 0) continue
    const entries = mine.map((b, i): LogEntry => {
      const ms = elapsedMs(b, now)
      return {
        id: b.id,
        number: i + 1,
        startedAt: b.startedAt,
        stoppedAt: b.stoppedAt,
        ms,
        status: statusOf(ms, limits),
        running: b.stoppedAt === null,
      }
    })
    const done = entries.filter((e) => !e.running)
    for (const e of done) {
      all.push(e.ms)
      if (e.status === 'over') over++
    }
    rows.push({ member, entries, finished: done.length, averageMs: average(done.map((e) => e.ms)) })
  }
  return { rows, finished: all.length, averageMs: average(all), over }
}

/** The time of day a moment falls on, in minutes, by the device's clock. */
export function minuteOfDay(ms: number): number {
  const d = new Date(ms)
  return d.getHours() * 60 + d.getMinutes()
}
