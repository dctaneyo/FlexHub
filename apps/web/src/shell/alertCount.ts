import type { Rules } from '@flexhub/shared'
import { type Batch, elapsedMs, type Limits, minutesIntoDay, statusOf } from '../batches/timer'
import { dueNow } from '../schedule/due'
import type { EntryRow } from '../schedule/model'
import type { Member } from '../team/roster'

export interface TabAlerts {
  /** Breaks and meals at or past their time and not yet taken. */
  due: number
  /** Of those, how many are 15 minutes or more late. */
  dueLate: number
  /** Running batches that have reached the yellow limit but not the over limit. */
  watch: number
  /** Running batches that are over. */
  over: number
}
export const NO_ALERTS: TabAlerts = { due: 0, dueLate: 0, watch: 0, over: 0 }

/** What needs attention today, counted for the tab bar. Quiet when there is nothing. */
export function countAlerts(args: {
  members: readonly Member[]
  entries: readonly EntryRow[]
  batches: readonly Batch[]
  now: number
  today: string
  rules: Rules
  limits: Limits
}): TabAlerts {
  const { members, entries, batches, now, today, rules, limits } = args
  const minutesNow = minutesIntoDay(today, now)
  const due = minutesNow === null ? [] : dueNow(members, entries, minutesNow, rules).due
  const onDay = new Set(members.filter((m) => !m.isTl && !m.callOut).map((m) => m.id))
  // One timer per person: their longest running one.
  const longest = new Map<string, number>()
  for (const b of batches) {
    if (b.stoppedAt !== null || !onDay.has(b.shiftId)) continue
    longest.set(b.shiftId, Math.max(longest.get(b.shiftId) ?? 0, elapsedMs(b, now)))
  }
  const states = [...longest.values()].map((ms) => statusOf(ms, limits))
  return {
    due: due.length,
    dueLate: due.filter((d) => d.lateBy >= 15).length,
    watch: states.filter((s) => s === 'watch').length,
    over: states.filter((s) => s === 'over').length,
  }
}
