import { formatTime } from '../design/time'
import type { EntryRow } from '../schedule/model'
import type { Member } from '../team/roster'
import type { FloorInfo } from './floor'
import { minuteOfDay } from './log'
import { type Limits, statusOf } from './timer'
export interface NeedItem {
  member: Member
  /** The thing that needs doing, as the button that does it. */
  action: 'send-meal' | 'stop' | 'back'
  /** What is going on, in a few words. */
  text: string
  /** `over` is a meal at risk, or a timer past its limit; `watch` is everything else. */
  tone: 'over' | 'watch'
  entry: EntryRow | null
  /** A meal not taken at 5.75 hours: above everything else. */
  compliance?: boolean
}
const ORDER: Record<NeedItem['action'], number> = {
  'send-meal': 0,
  stop: 1,
  back: 2,
}
/**
 * Who needs something done right now, most urgent first: meals at risk, timers that are long or
 * over, and people due back from a break or meal. A break or meal that is merely due is not listed:
 * the tile shows its time, and not everyone's is logged.
 */
export function needsYou(args: {
  members: readonly Member[]
  info: ReadonlyMap<string, FloorInfo>
  /** Elapsed milliseconds of each person's running timer, by shift. */
  timers: ReadonlyMap<string, number>
  limits: Limits
  nowMs: number
}): NeedItem[] {
  const out: NeedItem[] = []
  for (const member of args.members) {
    const info = args.info.get(member.id)
    if (!info) continue
    const owed = info.entries.find((e) => e.kind === 'meal' && e.takenAt === null) ?? null
    if (info.compliance)
      out.push({
        member,
        action: 'send-meal',
        text: `Meal by ${formatTime(info.compliance.markMin)}`,
        tone: 'over',
        entry: owed,
        compliance: true,
      })
    const ms = args.timers.get(member.id)
    if (ms !== undefined) {
      const status = statusOf(ms, args.limits)
      if (status !== 'ok')
        out.push({
          member,
          action: 'stop',
          text: status === 'over' ? 'Timer over' : 'Timer long',
          tone: status === 'over' ? 'over' : 'watch',
          entry: null,
        })
    }
    if (info.away) {
      const backBy = (info.away.takenAt ?? 0) + info.away.lengthMin * 60_000
      if (backBy <= args.nowMs + 120_000)
        out.push({
          member,
          action: 'back',
          text: `${info.away.kind === 'break' ? 'Break' : 'Meal'} till ${formatTime(minuteOfDay(backBy))}`,
          tone: 'watch',
          entry: info.away,
        })
    }
  }
  return out.sort(
    (a, b) =>
      Number(Boolean(b.compliance)) - Number(Boolean(a.compliance)) ||
      (a.tone === b.tone ? 0 : a.tone === 'over' ? -1 : 1) ||
      ORDER[a.action] - ORDER[b.action] ||
      a.member.name.localeCompare(b.member.name),
  )
}
