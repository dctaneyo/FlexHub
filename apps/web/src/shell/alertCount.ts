import type { Rules } from '@flexhub/shared'
import { type Batch, elapsedMs, type Limits, minutesIntoDay, statusOf } from '../batches/timer'
import { mealCompliance } from '../schedule/compliance'
import { dueNow, MISSED_MIN } from '../schedule/due'
import type { EntryRow } from '../schedule/model'
import type { Member } from '../team/roster'

export interface TabAlerts {
  /** Breaks and meals at or past their time, not yet taken, and not long enough ago to be missed. */
  due: number
  /** Of those, how many are 15 minutes or more late. */
  dueLate: number
  /** Running batches that have reached the yellow limit but not the over limit. */
  watch: number
  /** Running batches that are over. */
  over: number
  /** Everyone past 5.75 hours into their shift with a meal not taken, with the 6 hour mark. */
  compliance: ComplianceAlert[]
}
export interface ComplianceAlert {
  name: string
  markMin: number
  /** Their shift, for sending them. */
  shiftId: string
  /** Their meal on the schedule that is not taken yet, or null when they have none. */
  mealId: string | null
}
export const NO_ALERTS: TabAlerts = { due: 0, dueLate: 0, watch: 0, over: 0, compliance: [] }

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
  // One planned an hour ago and never marked is a question for Floor's menu, not a count.
  const due =
    minutesNow === null
      ? []
      : dueNow(members, entries, minutesNow, rules).due.filter((d) => d.lateBy < MISSED_MIN)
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
    compliance: mealCompliance(members, entries, minutesNow, rules).map((c) => ({
      name: c.member.name,
      markMin: c.markMin,
      shiftId: c.member.id,
      mealId:
        entries.find((e) => e.shiftId === c.member.id && e.kind === 'meal' && e.takenAt === null)
          ?.id ?? null,
    })),
  }
}
