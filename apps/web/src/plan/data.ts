import { skipReason, spikeWindows } from '@flexhub/shared'
import { parseIso } from '../design/date'
import { formatTime } from '../design/time'
import type { EntryRow, SpikeRow } from '../schedule/model'
import type { Member } from '../team/roster'

export interface PlanRow {
  name: string
  /** Grid style: 630a-3p */
  shift: string
  /** 9:15, or "self" for someone who schedules their own, or empty. */
  break: string
  meal: string
}
export interface PlanData {
  /** YYYY-MM-DD */
  date: string
  forecastOpu: string
  forecastSfs: string
  rows: PlanRow[]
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

/**
 * What goes on the Daily Plan. Everyone working who is not a team lead is listed in start order.
 * Team members who schedule themselves say so. Called-out team members go in the Call-Outs box
 * instead of the table.
 */
export function buildPlan(args: {
  date: string
  forecastOpu: string
  forecastSfs: string
  members: readonly Member[]
  entries: readonly EntryRow[]
  spikes: readonly SpikeRow[]
}): PlanData {
  const rows: PlanRow[] = []
  for (const m of [...args.members].sort(
    (a, b) => a.startMin - b.startMin || a.name.localeCompare(b.name),
  )) {
    if (m.isTl || m.callOut) continue
    const mine = args.entries.filter((e) => e.shiftId === m.id)
    const reason = skipReason(m)
    const at = (kind: 'break' | 'meal') => {
      const e = mine.find((x) => x.kind === kind)
      if (e) return sheetTime(e.startMin)
      return reason === 'self-scheduled' ? 'self' : ''
    }
    rows.push({
      name: m.name,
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
    spikes: spikeWindows(args.spikes).map((w) => ({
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
