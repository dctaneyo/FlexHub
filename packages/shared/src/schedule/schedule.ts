import { BACK_WITH, BREAK, GAP, MEAL, QUARTER, SELF_SCHEDULE, SPIKE_LENGTH } from './rules'

export interface ScheduleShift {
  id: string
  startMin: number
  endMin: number
  isTl: boolean
  callOut: boolean
}
export interface Spike {
  startMin: number
  /** How many more team members are needed than are scheduled. */
  delta: number
}
export interface PlannedEntry {
  shiftId: string
  kind: 'break' | 'meal'
  startMin: number
  lengthMin: number
  locked: boolean
  /** Why it is not at its ideal time, in words for the person reading the schedule. Null when it is. */
  reason: string | null
}
export type SkipReason = 'team-lead' | 'called-out' | 'self-scheduled' | 'under-4-hours'
export interface ScheduleInput {
  shifts: readonly ScheduleShift[]
  spikes?: readonly Spike[]
  /** Entries that must stay exactly where they are. They still count when placing everyone else. */
  locked?: ReadonlyArray<Pick<PlannedEntry, 'shiftId' | 'kind' | 'startMin' | 'lengthMin'>>
  /** Defaults to the usual cutoffs: before 3:00a and 10:00p or later. */
  selfSchedule?: { before: number; from: number }
}
export interface ScheduleResult {
  entries: PlannedEntry[]
  skipped: Array<{ shiftId: string; reason: SkipReason }>
  /** Entries that could not be placed inside the rules at all. */
  problems: Array<{ shiftId: string; kind: 'break' | 'meal'; message: string }>
  stats: {
    peakBreaks: number
    peakMeals: number
    /** Entries that overlap a spike, because nothing else fit. */
    inSpike: number
    /** Meals planned less than 2 hours after the break. */
    shortGaps: number
  }
}

// How much each thing is worth avoiding. A spike beats overlapping someone else, which beats
// drifting from the ideal time. Only the relative sizes matter.
const W = {
  spikeQuarter: 50,
  spikeDelta: 2,
  sameKind: 25,
  otherKind: 4,
  idealQuarter: 3,
  gapBelowMinimum: 200,
} as const

const quarters = (minutes: number) => Math.ceil(minutes / QUARTER)
const snap = (minutes: number) => Math.round(minutes / QUARTER) * QUARTER

/** Why a team member gets no schedule, or null when they do. */
export function skipReason(
  shift: ScheduleShift,
  selfSchedule: { before: number; from: number } = SELF_SCHEDULE,
): SkipReason | null {
  if (shift.isTl) return 'team-lead'
  if (shift.callOut) return 'called-out'
  if (shift.startMin < selfSchedule.before || shift.startMin >= selfSchedule.from)
    return 'self-scheduled'
  if (shift.endMin - shift.startMin < BREAK.minShift) return 'under-4-hours'
  return null
}

/** Where each spike window runs: an hour, or until the next spike if that comes sooner. */
export function spikeWindows(
  spikes: readonly Spike[],
): Array<{ from: number; to: number; delta: number }> {
  const sorted = [...spikes].sort((a, b) => a.startMin - b.startMin)
  return sorted.map((spike, i) => {
    const next = sorted.slice(i + 1).find((s) => s.startMin > spike.startMin)
    return {
      from: spike.startMin,
      to: Math.min(spike.startMin + SPIKE_LENGTH, next?.startMin ?? Infinity),
      delta: spike.delta,
    }
  })
}

interface Person {
  shift: ScheduleShift
  breakWindow: number[] | null
  mealWindow: number[] | null
  breakIdeal: number
  fixedBreak: number | null
  fixedMeal: number | null
}

/** Every quarter-hour a thing could start at, inside the window and back with an hour left. */
function candidates(
  shift: ScheduleShift,
  earliest: number,
  latest: number,
  length: number,
): number[] {
  const first = Math.ceil((shift.startMin + earliest) / QUARTER) * QUARTER
  const last = Math.min(shift.startMin + latest, shift.endMin - BACK_WITH - length)
  const slots: number[] = []
  for (let s = first; s <= last; s += QUARTER) slots.push(s)
  return slots
}

function breakIdeal(shift: ScheduleShift): number {
  const length = shift.endMin - shift.startMin
  if (length >= BREAK.midShiftBelow) return shift.startMin + BREAK.ideal
  // The middle of the shift, so a short shift is not sent on break too early.
  return snap(shift.startMin + length / 2 - BREAK.length / 2)
}

const nearest = (slots: readonly number[], target: number) =>
  slots.reduce(
    (best, s) => (Math.abs(s - target) < Math.abs(best - target) ? s : best),
    slots[0] as number,
  )

/** Builds the break and meal schedule for a day. Same input, same answer. */
export function buildSchedule(input: ScheduleInput): ScheduleResult {
  const skipped: ScheduleResult['skipped'] = []
  const problems: ScheduleResult['problems'] = []
  const people: Person[] = []
  const locked = input.locked ?? []

  for (const shift of input.shifts) {
    const reason = skipReason(shift, input.selfSchedule)
    if (reason) {
      skipped.push({ shiftId: shift.id, reason })
      continue
    }
    const length = shift.endMin - shift.startMin
    const lockedBreak = locked.find((l) => l.shiftId === shift.id && l.kind === 'break')
    const lockedMeal = locked.find((l) => l.shiftId === shift.id && l.kind === 'meal')
    const breakWindow = candidates(shift, BREAK.earliest, BREAK.latest, BREAK.length)
    const mealWindow =
      length >= MEAL.minShift ? candidates(shift, MEAL.earliest, MEAL.latest, MEAL.length) : null
    const person: Person = {
      shift,
      breakWindow: lockedBreak ? null : breakWindow,
      mealWindow: lockedMeal ? null : mealWindow,
      breakIdeal: breakIdeal(shift),
      fixedBreak: lockedBreak?.startMin ?? null,
      fixedMeal: lockedMeal?.startMin ?? null,
    }
    if (!lockedBreak && breakWindow.length === 0)
      problems.push({
        shiftId: shift.id,
        kind: 'break',
        message: 'No break time fits inside the rules.',
      })
    if (!lockedMeal && mealWindow && mealWindow.length === 0)
      problems.push({
        shiftId: shift.id,
        kind: 'meal',
        message: 'No meal time fits inside the rules.',
      })
    people.push(person)
  }

  // Who is off the floor in each quarter hour, and how heavy each spike is.
  const size = 200
  const breakOn = new Array<number>(size).fill(0)
  const mealOn = new Array<number>(size).fill(0)
  const spikeAt = new Array<number>(size).fill(0)
  for (const w of spikeWindows(input.spikes ?? []))
    for (let q = Math.floor(w.from / QUARTER); q < Math.ceil(w.to / QUARTER) && q < size; q++)
      spikeAt[q] = (spikeAt[q] ?? 0) + W.spikeQuarter + W.spikeDelta * w.delta

  const mark = (on: number[], start: number, length: number, by: 1 | -1) => {
    for (
      let q = Math.floor(start / QUARTER);
      q < Math.floor(start / QUARTER) + quarters(length);
      q++
    )
      on[q] = (on[q] ?? 0) + by
  }
  const crowd = (same: number[], other: number[], start: number, length: number) => {
    let cost = 0
    for (
      let q = Math.floor(start / QUARTER);
      q < Math.floor(start / QUARTER) + quarters(length);
      q++
    )
      cost += (same[q] ?? 0) * W.sameKind + (other[q] ?? 0) * W.otherKind + (spikeAt[q] ?? 0)
    return cost
  }
  const breakCost = (p: Person, start: number) =>
    crowd(breakOn, mealOn, start, BREAK.length) +
    (W.idealQuarter * Math.abs(start - p.breakIdeal)) / QUARTER
  const mealCost = (p: Person, start: number, breakStart: number | null) => {
    let cost = crowd(mealOn, breakOn, start, MEAL.length)
    if (breakStart !== null) {
      const gap = start - breakStart
      cost += (W.idealQuarter * Math.abs(gap - GAP.ideal)) / QUARTER
      if (gap < GAP.minimum) cost += W.gapBelowMinimum
    } else {
      cost += (W.idealQuarter * Math.abs(start - (p.shift.startMin + MEAL.earliest))) / QUARTER
    }
    return cost
  }

  const chosenBreak = new Map<string, number>()
  const chosenMeal = new Map<string, number>()
  for (const p of people) {
    if (p.fixedBreak !== null) {
      chosenBreak.set(p.shift.id, p.fixedBreak)
      mark(breakOn, p.fixedBreak, BREAK.length, 1)
    }
    if (p.fixedMeal !== null) {
      chosenMeal.set(p.shift.id, p.fixedMeal)
      mark(mealOn, p.fixedMeal, MEAL.length, 1)
    }
  }

  const byFewestChoices = (key: 'breakWindow' | 'mealWindow') =>
    people
      .filter((p) => p[key] && (p[key] as number[]).length > 0)
      .sort(
        (a, b) =>
          (a[key] as number[]).length - (b[key] as number[]).length ||
          a.shift.startMin - b.shift.startMin ||
          a.shift.id.localeCompare(b.shift.id),
      )

  // 1. All the breaks first, the way you plan them by hand. The most hemmed-in shifts choose first.
  for (const p of byFewestChoices('breakWindow')) {
    const slots = p.breakWindow as number[]
    let best = slots[0] as number
    let bestCost = Number.POSITIVE_INFINITY
    for (const s of slots) {
      const cost = breakCost(p, s)
      if (cost < bestCost) {
        best = s
        bestCost = cost
      }
    }
    chosenBreak.set(p.shift.id, best)
    mark(breakOn, best, BREAK.length, 1)
  }
  // 2. Then the meals, each one aiming for 2 hours after that person's break.
  for (const p of byFewestChoices('mealWindow')) {
    const slots = p.mealWindow as number[]
    const b = chosenBreak.get(p.shift.id) ?? null
    let best = slots[0] as number
    let bestCost = Number.POSITIVE_INFINITY
    for (const s of slots) {
      const cost = mealCost(p, s, b)
      if (cost < bestCost) {
        best = s
        bestCost = cost
      }
    }
    chosenMeal.set(p.shift.id, best)
    mark(mealOn, best, MEAL.length, 1)
  }
  // 3. Take each person out and put them back at their best break and meal together, a few times
  // over, until nothing improves. This fixes early choices that later ones made worse.
  const movable = people.filter(
    (p) => (p.breakWindow?.length ?? 0) > 0 || (p.mealWindow?.length ?? 0) > 0,
  )
  for (let round = 0; round < 4; round++) {
    let improved = false
    for (const p of movable) {
      const id = p.shift.id
      const oldBreak = chosenBreak.get(id)
      const oldMeal = chosenMeal.get(id)
      const mutableBreak = p.breakWindow !== null && oldBreak !== undefined
      const mutableMeal = p.mealWindow !== null && oldMeal !== undefined
      if (!mutableBreak && !mutableMeal) continue
      if (mutableBreak) mark(breakOn, oldBreak as number, BREAK.length, -1)
      if (mutableMeal) mark(mealOn, oldMeal as number, MEAL.length, -1)
      const breaks = mutableBreak ? (p.breakWindow as number[]) : [chosenBreak.get(id) ?? null]
      const meals = mutableMeal ? (p.mealWindow as number[]) : [null]
      const total = (b: number | null, m: number | null) =>
        (mutableBreak && b !== null ? breakCost(p, b) : 0) +
        (mutableMeal && m !== null ? mealCost(p, m, b ?? chosenBreak.get(id) ?? null) : 0)
      let bestB = oldBreak ?? null
      let bestM = oldMeal ?? null
      let bestCost = total(bestB, bestM)
      for (const b of breaks) {
        for (const m of meals) {
          const cost = total(b, m)
          if (cost < bestCost - 1e-9) {
            bestCost = cost
            bestB = b
            bestM = m
          }
        }
      }
      if (bestB !== oldBreak || bestM !== oldMeal) improved = true
      if (mutableBreak && bestB !== null) chosenBreak.set(id, bestB)
      if (mutableMeal && bestM !== null) chosenMeal.set(id, bestM)
      if (mutableBreak) mark(breakOn, chosenBreak.get(id) as number, BREAK.length, 1)
      if (mutableMeal) mark(mealOn, chosenMeal.get(id) as number, MEAL.length, 1)
    }
    if (!improved) break
  }

  // Build the answer and say why anything is off its ideal time.
  const windows = spikeWindows(input.spikes ?? [])
  const overlaps = (start: number, length: number) =>
    windows.find((w) => start < w.to && start + length > w.from)
  const time = (m: number) => {
    const h = Math.floor(m / 60) % 24
    return `${h % 12 || 12}:${String(m % 60).padStart(2, '0')}${h >= 12 ? 'p' : 'a'}`
  }
  const entries: PlannedEntry[] = []
  for (const p of people) {
    const id = p.shift.id
    const b = chosenBreak.get(id)
    const m = chosenMeal.get(id)
    const idealMeal =
      b !== undefined ? Math.max(p.shift.startMin + MEAL.earliest, b + GAP.ideal) : null
    if (b !== undefined) {
      let reason: string | null = null
      const spike = overlaps(b, BREAK.length)
      if (spike) reason = `During the ${time(spike.from)} spike: no other time fits.`
      else if (b !== p.breakIdeal) {
        const hit = overlaps(p.breakIdeal, BREAK.length)
        reason = hit
          ? `Moved to stay out of the ${time(hit.from)} spike.`
          : 'Moved to keep other breaks apart.'
      }
      entries.push({
        shiftId: id,
        kind: 'break',
        startMin: b,
        lengthMin: BREAK.length,
        locked: p.fixedBreak !== null,
        reason: p.fixedBreak !== null ? null : reason,
      })
    }
    if (m !== undefined) {
      let reason: string | null = null
      const spike = overlaps(m, MEAL.length)
      const target = idealMeal !== null ? nearest(p.mealWindow ?? [m], idealMeal) : m
      if (spike) reason = `During the ${time(spike.from)} spike: no other time fits.`
      else if (b !== undefined && m - b < GAP.ideal && m !== target)
        reason = 'Closer to the break than the 2 hour ideal.'
      else if (m !== target) {
        const hit = overlaps(target, MEAL.length)
        reason = hit
          ? `Moved to stay out of the ${time(hit.from)} spike.`
          : 'Moved to keep other meals apart.'
      }
      entries.push({
        shiftId: id,
        kind: 'meal',
        startMin: m,
        lengthMin: MEAL.length,
        locked: p.fixedMeal !== null,
        reason: p.fixedMeal !== null ? null : reason,
      })
    }
  }
  entries.sort(
    (a, b) =>
      a.startMin - b.startMin || a.kind.localeCompare(b.kind) || a.shiftId.localeCompare(b.shiftId),
  )

  const peak = (kind: 'break' | 'meal') => {
    const on = new Array<number>(size).fill(0)
    for (const e of entries) if (e.kind === kind) mark(on, e.startMin, e.lengthMin, 1)
    return Math.max(0, ...on)
  }
  const gapOf = (id: string) => {
    const b = chosenBreak.get(id)
    const m = chosenMeal.get(id)
    return b !== undefined && m !== undefined ? m - b : null
  }
  return {
    entries,
    skipped,
    problems,
    stats: {
      peakBreaks: peak('break'),
      peakMeals: peak('meal'),
      inSpike: entries.filter((e) => overlaps(e.startMin, e.lengthMin)).length,
      shortGaps: people.filter((p) => (gapOf(p.shift.id) ?? GAP.ideal) < GAP.ideal).length,
    },
  }
}
