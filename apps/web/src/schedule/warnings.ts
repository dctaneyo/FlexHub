import { checkEntry, DEFAULT_RULES, type Rules, type SkipReason } from '@flexhub/shared'
import { formatTime } from '../design/time'
import { type Member, working } from '../team/roster'
import { type EntryRow, needs, staleEntries } from './model'
/** One thing about the schedule that is worth a look, in words, with an id that stays the same. */
export interface ScheduleWarning {
  id: string
  text: string
}
const WHY: Record<SkipReason, string> = {
  'other-center': 'they work in another work center',
  'team-lead': 'team leads are not scheduled',
  'called-out': 'they called out',
  'self-scheduled': 'they schedule their own breaks and meals',
  'under-4-hours': 'the shift is under 4 hours',
}
const hours = (m: Member) => {
  const h = working(m)
  return `${formatTime(h.startMin)} to ${formatTime(h.endMin)}`
}
/**
 * Everything on the schedule that does not add up, each saying who, what and when: people who need
 * a break or meal and have none, and breaks and meals that no longer fit the hours being worked.
 * The id changes when the facts do, so an ignored warning comes back if the situation changes.
 */
export function scheduleWarnings(
  members: readonly Member[],
  entries: readonly EntryRow[],
  rules: Rules = DEFAULT_RULES,
): ScheduleWarning[] {
  const out: ScheduleWarning[] = []
  for (const m of members) {
    const n = needs(m, rules)
    if (n.reason) continue
    const mine = entries.filter((e) => e.shiftId === m.id)
    const lacking = (['break', 'meal'] as const).filter(
      (kind) => n[kind] && !mine.some((e) => e.kind === kind),
    )
    if (lacking.length > 0)
      out.push({
        id: `missing:${m.id}:${lacking.join('+')}`,
        text: `${m.name} has no ${lacking.join(' or ')} yet.`,
      })
  }
  // The same break or meal twice for one person. A rebuild keeps the one that matters and removes
  // the other, and this says so before it happens.
  for (const m of members) {
    for (const kind of ['break', 'meal'] as const) {
      const twice = entries
        .filter((e) => e.shiftId === m.id && e.kind === kind)
        .sort((a, b) => a.startMin - b.startMin)
      if (twice.length < 2) continue
      out.push({
        id: `twice:${m.id}:${kind}:${twice.map((e) => e.id).join(',')}`,
        text: `${m.name} has ${twice.length} ${kind}s, at ${twice.map((e) => formatTime(e.startMin)).join(' and ')}. Rebuild keeps one.`,
      })
    }
  }
  const byId = new Map(members.map((m) => [m.id, m]))
  for (const e of staleEntries(members, entries, rules)) {
    const m = byId.get(e.shiftId)
    if (!m) continue
    const h = working(m)
    const n = needs(m, rules)
    const what = `${m.name}'s ${e.kind} at ${formatTime(e.startMin)}`
    let text: string
    if (n.reason) text = `${what} is no longer needed: ${WHY[n.reason]}.`
    else if (!n[e.kind])
      text = `${what} is no longer needed: their shift is now ${hours(m)}, under ${rules.meal.minShift / 60} hours.`
    else {
      const why = checkEntry(e, h, [], [], rules)[0] ?? 'It is outside the rules.'
      text = `${what} does not fit their hours, ${hours(m)}. ${why}`
    }
    out.push({ id: `stale:${e.id}:${e.startMin}:${h.startMin}-${h.endMin}`, text })
  }
  return out
}
/** The ids kept in a day's "ignore" list, and back. */
export const readIgnored = (value: unknown): Set<string> =>
  new Set(typeof value === 'string' ? value.split('|').filter(Boolean) : [])
export const writeIgnored = (ids: Iterable<string>): string | null => {
  const list = [...ids]
  return list.length > 0 ? list.join('|') : null
}
