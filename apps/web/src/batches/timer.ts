import type { StoredRow } from '../sync/db'

/** A batch runs normally up to 25 minutes, needs a look from 25, and is over after 30. */
export const WATCH_AT_MS = 25 * 60_000
export const OVER_AFTER_MS = 30 * 60_000

export interface Batch {
  id: string
  /** The team member's shift row on the day. */
  shiftId: string
  /** Epoch milliseconds. */
  startedAt: number
  stoppedAt: number | null
}
export type TimerStatus = 'ok' | 'watch' | 'over'

export function batchesFor(dayId: string | null, rows: readonly StoredRow[]): Batch[] {
  if (!dayId) return []
  return rows
    .filter((r) => r.fields.dayId === dayId)
    .map((r) => ({
      id: r.id,
      shiftId: String(r.fields.dayTmId),
      startedAt: Number(r.fields.startedAt),
      stoppedAt: r.fields.stoppedAt == null ? null : Number(r.fields.stoppedAt),
    }))
}

/** How long a batch has run: until it was stopped, or until `now` while it is still running. */
export const elapsedMs = (batch: Pick<Batch, 'startedAt' | 'stoppedAt'>, now: number): number =>
  Math.max(0, (batch.stoppedAt ?? now) - batch.startedAt)

/** When a batch turns yellow and when it is over. Settings can change both. */
export interface Limits {
  watchMs: number
  overMs: number
  /** The over limit in whole minutes, for the words on screen: "Over 30". */
  overMin: number
}
export const limitsFromMinutes = (watchMin: number, overMin: number): Limits => ({
  watchMs: watchMin * 60_000,
  overMs: overMin * 60_000,
  overMin,
})
export const DEFAULT_LIMITS: Limits = limitsFromMinutes(25, 30)

/** Judged on the whole seconds the clock shows, so a clock reading 30:00 is never marked over. */
export function statusOf(ms: number, limits: Limits = DEFAULT_LIMITS): TimerStatus {
  const shown = Math.floor(ms / 1000) * 1000
  if (shown > limits.overMs) return 'over'
  if (shown >= limits.watchMs) return 'watch'
  return 'ok'
}

/** The word shown with a tinted batch, so color never carries the meaning alone. */
export const statusWord = (status: TimerStatus, limits: Limits = DEFAULT_LIMITS): string =>
  status === 'over' ? `Over ${limits.overMin}` : status === 'watch' ? 'Check' : ''

/** 7:05, 27:30, or 1:02:03 past an hour. Whole seconds, rounded down, so it never runs ahead. */
export function formatElapsed(ms: number): string {
  const total = Math.floor(ms / 1000)
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  const ss = String(s).padStart(2, '0')
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`
}

/** Today's finished batches for one team member: how many, and how long the latest took. */
export function summaryFor(batches: readonly Batch[]): { count: number; lastMs: number | null } {
  const done = batches
    .filter((b) => b.stoppedAt !== null)
    .sort((a, b) => (b.stoppedAt as number) - (a.stoppedAt as number))
  const last = done[0]
  return { count: done.length, lastMs: last ? elapsedMs(last, 0) : null }
}

/** A team member counts as on duty this long before their shift starts, in case they come in early. */
/** Team members may clock in this long before their shift starts, and are on the floor from then. */
export const EARLY_MINUTES = 5

/**
 * How many minutes into the selected day it is now, by the device's clock. Null when the day is
 * not today or last night's (a future day, or one more than a day gone), where "on shift now"
 * means nothing and everyone should be listed.
 */
export function minutesIntoDay(date: string, now: number): number | null {
  const [y, m, d] = date.split('-').map(Number)
  if (!y || !m || !d) return null
  const minutes = Math.floor((now - new Date(y, m - 1, d).getTime()) / 60_000)
  return minutes >= 0 && minutes < 2 * 1440 ? minutes : null
}

/** Whether a shift is under way now, allowing for coming in a little early. */
export function onDuty(shift: { startMin: number; endMin: number }, minutesNow: number): boolean {
  return minutesNow >= shift.startMin - EARLY_MINUTES && minutesNow < shift.endMin
}
