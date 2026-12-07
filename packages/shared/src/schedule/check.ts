import { DEFAULT_RULES, QUARTER, type Rules } from './rules'
import { type PlannedEntry, type ScheduleShift, type Spike, spikeWindows } from './schedule'

const clock = (m: number) => {
  const h = Math.floor(m / 60) % 24
  return `${h % 12 || 12}:${String(m % 60).padStart(2, '0')}${h >= 12 ? 'p' : 'a'}`
}
const span = (m: number) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`

type Entry = Pick<PlannedEntry, 'kind' | 'startMin' | 'lengthMin'>
type Hours = Pick<ScheduleShift, 'startMin' | 'endMin'>

/**
 * Whether a break or meal sits where the rules allow: inside its window, on a quarter hour, and
 * back with enough of the shift left. Spikes and the gap between break and meal are judgment calls
 * and are not part of this.
 */
export function fitsRules(entry: Entry, shift: Hours, rules: Rules = DEFAULT_RULES): boolean {
  const into = entry.startMin - shift.startMin
  const window = entry.kind === 'break' ? rules.break : rules.meal
  return (
    entry.startMin % QUARTER === 0 &&
    into >= window.earliest &&
    into <= window.latest &&
    entry.startMin + entry.lengthMin <= shift.endMin - rules.backWith
  )
}

/**
 * What is off about a break or meal, in words. Used when someone moves one by hand: the app
 * allows it and says what the rules would say, because the person on the floor knows best.
 * `others` are the same person's other entries, for the break-to-meal gap.
 */
export function checkEntry(
  entry: Entry,
  shift: Hours,
  spikes: readonly Spike[],
  others: ReadonlyArray<Pick<PlannedEntry, 'kind' | 'startMin'>> = [],
  rules: Rules = DEFAULT_RULES,
): string[] {
  const warnings: string[] = []
  const into = entry.startMin - shift.startMin
  const label = entry.kind === 'break' ? 'Break' : 'Meal'
  if (entry.startMin % QUARTER !== 0) warnings.push('Start on :00, :15, :30 or :45.')
  if (entry.kind === 'break') {
    if (into < rules.break.earliest)
      warnings.push(
        `Too early: breaks start ${span(rules.break.earliest)} or later into the shift.`,
      )
    else if (into > rules.break.latest)
      warnings.push(`Too late: breaks start by ${span(rules.break.latest)} into the shift.`)
  } else if (into < rules.meal.earliest) {
    warnings.push(`Too early: meals start ${span(rules.meal.earliest)} or later into the shift.`)
  } else if (into > rules.meal.latest) {
    warnings.push(
      `Too late: meals must start by ${span(rules.meal.latest)} into the shift, before the 6 hour mark.`,
    )
  }
  if (entry.startMin + entry.lengthMin > shift.endMin - rules.backWith)
    warnings.push(
      `${label} ends with less than an hour of the shift left (back by ${clock(shift.endMin - rules.backWith)}).`,
    )
  const spike = spikeWindows(spikes, rules.spikeLength).find(
    (w) => entry.startMin < w.to && entry.startMin + entry.lengthMin > w.from,
  )
  if (spike) warnings.push(`During the ${clock(spike.from)} spike.`)
  if (entry.kind === 'meal') {
    const earlier = others.find((o) => o.kind === 'break')
    if (earlier && entry.startMin < earlier.startMin) warnings.push('The meal is before the break.')
    else if (earlier && entry.startMin - earlier.startMin < rules.gap.minimum)
      warnings.push(
        `Only ${span(entry.startMin - earlier.startMin)} after the break. ${span(rules.gap.ideal)} is ideal.`,
      )
  }
  return warnings
}
