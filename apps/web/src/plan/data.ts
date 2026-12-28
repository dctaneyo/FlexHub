import { DEFAULT_RULES, type Rules, skipReason, spikeWindows } from '@flexhub/shared'
import { parseIso } from '../design/date'
import { formatTime } from '../design/time'
import { type EntryRow, type SpikeRow, toShift } from '../schedule/model'
import { type Member, working } from '../team/roster'
import { stintText } from '../team/support'

export interface PlanRow {
  name: string
  /** The scheduled length of the shift in hours, meal included: 8.5, 8, 7.75. */
  length: string
  /** Grid style: 630a-3p */
  shift: string
  /** 9:15, "---" when the shift is too short to need one, or empty when it is not planned yet. */
  break: string
  meal: string
}
export interface PlanData {
  /** YYYY-MM-DD */
  date: string
  forecastOpu: string
  forecastSfs: string
  rows: PlanRow[]
  /** Team members who schedule their own breaks and meals. They are not on the sheet. */
  selfScheduled: number
  /** Names for the SFS Team box. */
  sfs: string[]
  /** Names for the Workday Training box. */
  training: string[]
  /** Who supported another work center, where and when: "Ren: Grocery 10:15a–12:00p". */
  support: string[]
  spikes: Array<{ time: string; delta: string }>
  callOuts: string[]
}

/** The grid's time style: 6a, 630a, 1015a, 12p. */
export function gridTime(minutes: number): string {
  const t = formatTime(minutes) // 6:30a
  return t.replace(':00', '').replace(':', '')
}
/** A break or meal as written on the sheet: 9:15, with no a or p, as it is written by hand. */
const sheetTime = (minutes: number) => formatTime(minutes).slice(0, -1)

/** Hours between the shift's start and end, with the meal left in: 510 minutes is "8.5". */
export function shiftLength(startMin: number, endMin: number): string {
  return String(Math.round(((endMin - startMin) / 60) * 100) / 100)
}

/** What a short shift shows where a break or meal would go, so a blank means "not planned yet". */
export const NOT_NEEDED = '---'

/**
 * What goes on the Daily Plan, in start order. Team leads and call-outs are left off (call-outs
 * have their own box), and so is anyone who schedules their own breaks and meals, which keeps
 * the sheet to one page on most days. A shift too short for a break or a meal shows "---".
 */
export function buildPlan(args: {
  date: string
  forecastOpu: string
  forecastSfs: string
  members: readonly Member[]
  entries: readonly EntryRow[]
  spikes: readonly SpikeRow[]
  rules?: Rules
}): PlanData {
  const rules = args.rules ?? DEFAULT_RULES
  const rows: PlanRow[] = []
  let selfScheduled = 0
  for (const m of [...args.members].sort(
    (a, b) => a.startMin - b.startMin || a.name.localeCompare(b.name),
  )) {
    if (m.isTl || m.callOut) continue
    if (skipReason(toShift(m), rules) === 'self-scheduled') {
      selfScheduled++
      continue
    }
    const mine = args.entries.filter((e) => e.shiftId === m.id)
    // Whether a break or meal is needed depends on the hours actually worked.
    const hours = working(m)
    const length = hours.endMin - hours.startMin
    const at = (kind: 'break' | 'meal') => {
      const e = mine.find((x) => x.kind === kind)
      if (e) return sheetTime(e.startMin)
      const needed = length >= (kind === 'break' ? rules.break.minShift : rules.meal.minShift)
      return needed ? '' : NOT_NEEDED
    }
    rows.push({
      name: m.name,
      length: shiftLength(m.startMin, m.endMin),
      shift: `${gridTime(m.startMin)}-${gridTime(m.endMin)}`,
      break: at('break'),
      meal: at('meal'),
    })
  }
  return {
    date: args.date,
    forecastOpu: args.forecastOpu,
    forecastSfs: args.forecastSfs,
    rows,
    selfScheduled,
    sfs: args.members.filter((m) => m.sfs && !m.isTl && !m.callOut).map((m) => m.name),
    training: args.members.filter((m) => m.training && !m.isTl && !m.callOut).map((m) => m.name),
    support: args.members
      .filter((m) => (m.support ?? []).length > 0)
      .map((m) => `${m.name}: ${(m.support ?? []).map(stintText).join(', ')}`),
    spikes: spikeWindows(args.spikes, rules.spikeLength).map((w) => ({
      time: formatTime(w.from),
      delta: `+${w.delta}`,
    })),
    callOuts: args.members.filter((m) => m.callOut && !m.isTl).map((m) => m.name),
  }
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
export function formatPlanDate(iso: string): string {
  const ymd = parseIso(iso)
  if (!ymd) return iso
  const weekday = new Date(Date.UTC(ymd.y, ymd.m - 1, ymd.d)).getUTCDay()
  return `${DAYS[weekday]}, ${ymd.m}/${ymd.d}/${ymd.y}`
}
