import { buildSchedule, DEFAULT_RULES, fitsRules, type Rules } from '@flexhub/shared'
import { formatTime } from '../design/time'
import { type Member, working } from '../team/roster'
import {
  diffSchedule,
  type EntryRow,
  fixedForRebuild,
  needs,
  type ScheduleDiff,
  type SpikeRow,
  toShift,
} from './model'
/**
 * What a rebuild would write, without writing it. With `only`, everyone else's breaks and meals are
 * treated as set in stone and only that person is planned around them, so changing one person's
 * shift cannot shuffle anyone else.
 */
export function planDay(args: {
  date: string
  members: readonly Member[]
  entries: readonly EntryRow[]
  spikes: readonly SpikeRow[]
  rules?: Rules
  now: number
  only?: string
}) {
  const { only } = args
  const base = only
    ? args.entries.map((e) => (e.shiftId === only ? e : { ...e, locked: true }))
    : args.entries
  const fixed = fixedForRebuild(base, args.date, args.now)
  const result = buildSchedule({
    shifts: args.members.map(toShift),
    spikes: args.spikes,
    locked: fixed.entries.filter((x) => x.locked),
    rules: args.rules,
    notBefore: fixed.notBefore,
  })
  const scheduled = new Set(
    args.members.filter((m) => !needs(m, args.rules).reason).map((m) => m.id),
  )
  let diff = diffSchedule(fixed.entries, result.entries, scheduled)
  if (only) {
    const own = args.entries.filter((e) => e.shiftId === only)
    const mine = new Set(own.map((e) => e.id))
    const person = args.members.find((m) => m.id === only)
    const rules = args.rules ?? DEFAULT_RULES
    // A break or meal that still fits their new hours stays where it is: only what no longer fits
    // is moved, so a small change does not shuffle a day that was already fine.
    const stillFits = (id: string) => {
      const e = own.find((x) => x.id === id)
      return Boolean(
        e && person && needs(person, rules)[e.kind] && fitsRules(e, working(person), rules),
      )
    }
    diff = {
      create: diff.create.filter((p) => p.shiftId === only),
      update: diff.update.filter((u) => mine.has(u.id) && !stillFits(u.id)),
      remove: diff.remove.filter((id) => mine.has(id)),
    } satisfies ScheduleDiff
  }
  return { diff, result }
}
/** What happens to one person's break and meal when their hours change, in words. */
export function shiftPreview(args: {
  date: string
  /** The person with the new hours already on them. */
  member: Member
  members: readonly Member[]
  entries: readonly EntryRow[]
  spikes: readonly SpikeRow[]
  rules?: Rules
  now: number
}): string[] {
  const { diff } = planDay({ ...args, only: args.member.id })
  const mine = args.entries.filter((e) => e.shiftId === args.member.id)
  const out: string[] = []
  for (const kind of ['break', 'meal'] as const) {
    const label = kind === 'break' ? 'Break' : 'Meal'
    const was = mine.find((e) => e.kind === kind)
    const update = diff.update.find((u) => u.id === was?.id)
    const created = diff.create.find((p) => p.kind === kind)
    if (was && diff.remove.includes(was.id))
      out.push(`${label} ${formatTime(was.startMin)} is no longer needed`)
    else if (was && update && update.startMin !== was.startMin)
      out.push(`${label} ${formatTime(was.startMin)} to ${formatTime(update.startMin)}`)
    else if (!was && created) out.push(`${label} added at ${formatTime(created.startMin)}`)
  }
  return out
}
