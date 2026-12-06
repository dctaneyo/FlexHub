import { BACK_WITH, BREAK, GAP, MEAL, QUARTER } from './rules'
import { type PlannedEntry, type ScheduleShift, type Spike, spikeWindows } from './schedule'

const clock = (m: number) => {
  const h = Math.floor(m / 60) % 24
  return `${h % 12 || 12}:${String(m % 60).padStart(2, '0')}${h >= 12 ? 'p' : 'a'}`
}
const span = (m: number) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`

/**
 * What is off about a break or meal, in words. Used when someone moves one by hand: the app
 * allows it and says what the rules would say, because the person on the floor knows best.
 * `others` are the same person's other entries, for the break-to-meal gap.
 */
export function checkEntry(
  entry: Pick<PlannedEntry, 'kind' | 'startMin' | 'lengthMin'>,
  shift: Pick<ScheduleShift, 'startMin' | 'endMin'>,
  spikes: readonly Spike[],
  others: ReadonlyArray<Pick<PlannedEntry, 'kind' | 'startMin'>> = [],
): string[] {
  const warnings: string[] = []
  const into = entry.startMin - shift.startMin
  const label = entry.kind === 'break' ? 'Break' : 'Meal'
  if (entry.startMin % QUARTER !== 0) warnings.push('Start on :00, :15, :30 or :45.')
  if (entry.kind === 'break') {
    if (into < BREAK.earliest)
      warnings.push(`Too early: breaks start ${span(BREAK.earliest)} or later into the shift.`)
    else if (into > BREAK.latest)
      warnings.push(`Too late: breaks start by ${span(BREAK.latest)} into the shift.`)
  } else if (into < MEAL.earliest) {
    warnings.push(`Too early: meals start ${span(MEAL.earliest)} or later into the shift.`)
  } else if (into > MEAL.latest) {
    warnings.push(
      `Too late: meals must start by ${span(MEAL.latest)} into the shift, before the 6 hour mark.`,
    )
  }
  if (entry.startMin + entry.lengthMin > shift.endMin - BACK_WITH)
    warnings.push(
      `${label} ends with less than an hour of the shift left (back by ${clock(shift.endMin - BACK_WITH)}).`,
    )
  const spike = spikeWindows(spikes).find(
    (w) => entry.startMin < w.to && entry.startMin + entry.lengthMin > w.from,
  )
  if (spike) warnings.push(`During the ${clock(spike.from)} spike.`)
  if (entry.kind === 'meal') {
    const earlier = others.find((o) => o.kind === 'break')
    if (earlier && entry.startMin < earlier.startMin) warnings.push('The meal is before the break.')
    else if (earlier && entry.startMin - earlier.startMin < GAP.minimum)
      warnings.push(
        `Only ${span(entry.startMin - earlier.startMin)} after the break. ${span(GAP.ideal)} is ideal.`,
      )
  }
  return warnings
}
