import { DEFAULT_RULES, QUARTER, type Rules } from './rules'

export interface ScheduleShift {
  id: string
  startMin: number
  endMin: number
  isTl: boolean
  callOut: boolean
  /** On the SFS team. They may overlap anyone else's break or meal, but not each other's. */
  sfs?: boolean
  /** In Workday training: not on the floor, so overlaps and spikes do not matter for them. */
  training?: boolean
  /** The shift of someone to take breaks and meals with, such as a trainer and trainee. */
  partnerId?: string | null
  /** The name to use in reasons, such as "With Sam." */
  label?: string
  /** When the shift was scheduled to start, if the hours here are actual (a late arrival). */
  scheduledStartMin?: number
  /** Working in a work center whose breaks and meals are not ours to schedule. */
  otherCenter?: boolean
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
export type SkipReason =
  | 'other-center'
  | 'team-lead'
  | 'called-out'
  | 'self-scheduled'
  | 'under-4-hours'
export interface ScheduleInput {
  shifts: readonly ScheduleShift[]
  spikes?: readonly Spike[]
  /** Entries that must stay exactly where they are. They still count when placing everyone else. */
  locked?: ReadonlyArray<Pick<PlannedEntry, 'shiftId' | 'kind' | 'startMin' | 'lengthMin'>>
  /** The numbers to plan by. Defaults to Target's usual rules. */
  rules?: Rules
  /**
   * Nothing new is placed before this time of day, so rebuilding part way through the day leaves
   * what has already happened alone. Leave out when planning the whole day.
   */
  notBefore?: number
}
export interface ScheduleResult {
  entries: PlannedEntry[]
  skipped: Array<{ shiftId: string; reason: SkipReason }>
  /** Entries that could not be placed inside the rules at all. */
  problems: Array<{ shiftId: string; kind: 'break' | 'meal'; message: string }>
  stats: {
    /** The most on the floor team away at once. SFS and Workday training are not counted. */
    peakBreaks: number
    peakMeals: number
    /** Entries that overlap a spike, because nothing else fit. */
    inSpike: number
    /** Meals planned less than 2 hours after the break. */
    shortGaps: number
    /** The most SFS team members away at once. They are counted apart from the floor. */
    sfsPeakBreaks: number
    sfsPeakMeals: number
  }
}

// How much each thing is worth avoiding. A spike beats overlapping someone else, which beats
// drifting from the ideal time. A meal off the half hour costs less than one quarter-hour of
// overlap, so staggering wins when it is needed and :00 and :30 win when it is not. Two meals
// sharing more than 15 minutes costs extra on top, so when meals must overlap they are staggered
// by 15 minutes rather than sent together.
const W = {
  spikeQuarter: 50,
  spikeDelta: 2,
  sameKind: 25,
  mealPastQuarter: 30,
  otherKind: 4,
  idealQuarter: 3,
  offHalfHour: 12,
  gapBelowMinimum: 200,
} as const

const quarters = (minutes: number) => Math.ceil(minutes / QUARTER)
const snap = (minutes: number) => Math.round(minutes / QUARTER) * QUARTER

/** Why a team member gets no schedule, or null when they do. */
export function skipReason(shift: ScheduleShift, rules: Rules = DEFAULT_RULES): SkipReason | null {
  if (shift.otherCenter) return 'other-center'
  if (shift.isTl) return 'team-lead'
  if (shift.callOut) return 'called-out'
  // Who schedules themselves depends on when the shift is scheduled to start, not when they arrived.
  const planned = shift.scheduledStartMin ?? shift.startMin
  if (planned < rules.selfSchedule.before || planned >= rules.selfSchedule.from)
    return 'self-scheduled'
  if (shift.endMin - shift.startMin < rules.break.minShift) return 'under-4-hours'
  return null
}

/** Where each spike window runs: an hour, or until the next spike if that comes sooner. */
export function spikeWindows(
  spikes: readonly Spike[],
  spikeLength: number = DEFAULT_RULES.spikeLength,
): Array<{ from: number; to: number; delta: number }> {
  const sorted = [...spikes].sort((a, b) => a.startMin - b.startMin)
  return sorted.map((spike, i) => {
    const next = sorted.slice(i + 1).find((s) => s.startMin > spike.startMin)
    return {
      from: spike.startMin,
      to: Math.min(spike.startMin + spikeLength, next?.startMin ?? Infinity),
      delta: spike.delta,
    }
  })
}

/** Who counts against whom. The floor team and the SFS team are counted apart; training is not counted. */
type Pool = 'floor' | 'sfs' | 'none'
type Kind = 'break' | 'meal'

interface Person {
  shift: ScheduleShift
  pool: Pool
  breakSlots: number[]
  mealSlots: number[] | null
  breakIdeal: number
  fixedBreak: number | null
  fixedMeal: number | null
  partner: Person | null
}

/** A break or meal decided once for one person, or once for two people who go together. */
interface Group {
  kind: Kind
  people: Person[]
  slots: number[]
}

/** Every quarter-hour a thing could start at, inside the window and back with an hour left. */
function candidates(
  shift: ScheduleShift,
  earliest: number,
  latest: number,
  length: number,
  backWith: number,
  notBefore: number,
): number[] {
  const first = Math.max(Math.ceil((shift.startMin + earliest) / QUARTER) * QUARTER, notBefore)
  const last = Math.min(shift.startMin + latest, shift.endMin - backWith - length)
  const slots: number[] = []
  for (let s = first; s <= last; s += QUARTER) slots.push(s)
  return slots
}

function breakIdeal(shift: ScheduleShift, rules: Rules): number {
  const length = shift.endMin - shift.startMin
  if (length >= rules.break.midShiftBelow) return shift.startMin + rules.break.ideal
  // The middle of the shift, so a short shift is not sent on break too early.
  return snap(shift.startMin + length / 2 - rules.break.length / 2)
}

const nearest = (slots: readonly number[], target: number) =>
  slots.reduce(
    (best, s) => (Math.abs(s - target) < Math.abs(best - target) ? s : best),
    slots[0] as number,
  )

const clock = (m: number) => {
  const h = Math.floor(m / 60) % 24
  return `${h % 12 || 12}:${String(m % 60).padStart(2, '0')}${h >= 12 ? 'p' : 'a'}`
}

/** Builds the break and meal schedule for a day. Same input, same answer. */
export function buildSchedule(input: ScheduleInput): ScheduleResult {
  const R = input.rules ?? DEFAULT_RULES
  const notBefore = input.notBefore ?? 0
  const skipped: ScheduleResult['skipped'] = []
  const problems: ScheduleResult['problems'] = []
  const people: Person[] = []
  const locked = input.locked ?? []

  for (const shift of input.shifts) {
    const reason = skipReason(shift, R)
    if (reason) {
      skipped.push({ shiftId: shift.id, reason })
      continue
    }
    const length = shift.endMin - shift.startMin
    const lockedBreak = locked.find((l) => l.shiftId === shift.id && l.kind === 'break')
    const lockedMeal = locked.find((l) => l.shiftId === shift.id && l.kind === 'meal')
    const breakSlots = candidates(
      shift,
      R.break.earliest,
      R.break.latest,
      R.break.length,
      R.backWith,
      notBefore,
    )
    const mealSlots =
      length >= R.meal.minShift
        ? candidates(shift, R.meal.earliest, R.meal.latest, R.meal.length, R.backWith, notBefore)
        : null
    people.push({
      shift,
      pool: shift.training ? 'none' : shift.sfs ? 'sfs' : 'floor',
      breakSlots,
      mealSlots,
      breakIdeal: breakIdeal(shift, R),
      fixedBreak: lockedBreak?.startMin ?? null,
      fixedMeal: lockedMeal?.startMin ?? null,
      partner: null,
    })
    if (!lockedBreak && breakSlots.length === 0)
      problems.push({
        shiftId: shift.id,
        kind: 'break',
        message:
          notBefore > 0
            ? 'No break time is left inside the rules.'
            : 'No break time fits inside the rules.',
      })
    if (!lockedMeal && mealSlots && mealSlots.length === 0)
      problems.push({
        shiftId: shift.id,
        kind: 'meal',
        message:
          notBefore > 0
            ? 'No meal time is left inside the rules.'
            : 'No meal time fits inside the rules.',
      })
  }
  people.sort((a, b) => a.shift.id.localeCompare(b.shift.id))

  // Link people who go together. Either one naming the other is enough, and nobody has two partners.
  const byId = new Map(people.map((p) => [p.shift.id, p]))
  for (const p of people) {
    if (p.partner) continue
    const named = [
      p.shift.partnerId,
      ...people.filter((o) => o.shift.partnerId === p.shift.id).map((o) => o.shift.id),
    ]
    for (const id of named) {
      const q = id ? byId.get(id) : undefined
      if (q && q !== p && !q.partner) {
        p.partner = q
        q.partner = p
        break
      }
    }
  }

  // Who is away in each quarter hour, by pool, and how heavy each spike is.
  const size = 200
  const grid = () => new Array<number>(size).fill(0)
  const on: Record<Exclude<Pool, 'none'>, Record<Kind, number[]>> = {
    floor: { break: grid(), meal: grid() },
    sfs: { break: grid(), meal: grid() },
  }
  // Where each meal starts, by pool, so two meals sharing more than 15 minutes can be told apart
  // from a 15 minute stagger.
  const mealStarts: Record<Exclude<Pool, 'none'>, number[]> = { floor: grid(), sfs: grid() }
  const spikeAt = grid()
  for (const w of spikeWindows(input.spikes ?? [], R.spikeLength))
    for (let q = Math.floor(w.from / QUARTER); q < Math.ceil(w.to / QUARTER) && q < size; q++)
      spikeAt[q] = (spikeAt[q] ?? 0) + W.spikeQuarter + W.spikeDelta * w.delta

  const lengthOf = (kind: Kind) => (kind === 'break' ? R.break.length : R.meal.length)
  const mark = (p: Person, kind: Kind, start: number, by: 1 | -1) => {
    if (p.pool === 'none') return
    if (kind === 'meal') {
      const q = Math.floor(start / QUARTER)
      mealStarts[p.pool][q] = (mealStarts[p.pool][q] ?? 0) + by
    }
    const row = on[p.pool][kind]
    for (
      let q = Math.floor(start / QUARTER);
      q < Math.floor(start / QUARTER) + quarters(lengthOf(kind));
      q++
    )
      row[q] = (row[q] ?? 0) + by
  }

  const chosen: Record<Kind, Map<string, number>> = { break: new Map(), meal: new Map() }
  const gapCost = (breakStart: number, mealStart: number) => {
    const gap = mealStart - breakStart
    return (
      (W.idealQuarter * Math.abs(gap - R.gap.ideal)) / QUARTER +
      (gap < R.gap.minimum ? W.gapBelowMinimum : 0)
    )
  }
  const cost = (p: Person, kind: Kind, start: number): number => {
    let c = 0
    if (p.pool !== 'none') {
      const same = on[p.pool][kind]
      const other = on[p.pool][kind === 'break' ? 'meal' : 'break']
      for (
        let q = Math.floor(start / QUARTER);
        q < Math.floor(start / QUARTER) + quarters(lengthOf(kind));
        q++
      )
        c += (same[q] ?? 0) * W.sameKind + (other[q] ?? 0) * W.otherKind + (spikeAt[q] ?? 0)
      if (kind === 'meal') {
        // Each quarter hour shared with another meal past the first one.
        const q = Math.floor(start / QUARTER)
        const reach = quarters(R.meal.length) - 1
        for (let d = -reach + 1; d < reach; d++)
          c += (mealStarts[p.pool][q + d] ?? 0) * (reach - Math.abs(d)) * W.mealPastQuarter
      }
    }
    const id = p.shift.id
    if (kind === 'break') {
      c += (W.idealQuarter * Math.abs(start - p.breakIdeal)) / QUARTER
      const m = chosen.meal.get(id)
      if (m !== undefined) c += gapCost(start, m)
    } else {
      const b = chosen.break.get(id)
      if (b !== undefined) c += gapCost(b, start)
      else c += (W.idealQuarter * Math.abs(start - (p.shift.startMin + R.meal.earliest))) / QUARTER
      if (start % 30 !== 0) c += W.offHalfHour
    }
    return c
  }

  // Locked entries are fixed first. They count against everyone else but are never moved.
  for (const p of people) {
    if (p.fixedBreak !== null) {
      chosen.break.set(p.shift.id, p.fixedBreak)
      mark(p, 'break', p.fixedBreak, 1)
    }
    if (p.fixedMeal !== null) {
      chosen.meal.set(p.shift.id, p.fixedMeal)
      mark(p, 'meal', p.fixedMeal, 1)
    }
  }

  /** The decisions still to make for one kind: pairs share a time that suits both. */
  const groupsFor = (kind: Kind): Group[] => {
    const slotsOf = (p: Person) => (kind === 'break' ? p.breakSlots : p.mealSlots)
    const fixedOf = (p: Person) => (kind === 'break' ? p.fixedBreak : p.fixedMeal)
    const free = (p: Person) => fixedOf(p) === null && (slotsOf(p)?.length ?? 0) > 0
    const groups: Group[] = []
    const used = new Set<Person>()
    for (const p of people) {
      if (used.has(p) || !free(p)) continue
      used.add(p)
      const q = p.partner
      if (q && !used.has(q) && slotsOf(q) !== null) {
        const theirs = fixedOf(q)
        if (theirs !== null) {
          // The partner's time was set by hand: go with it if it is allowed for this person too.
          if ((slotsOf(p) as number[]).includes(theirs)) {
            groups.push({ kind, people: [p], slots: [theirs] })
            continue
          }
        } else if (free(q)) {
          const shared = (slotsOf(p) as number[]).filter((s) =>
            (slotsOf(q) as number[]).includes(s),
          )
          if (shared.length > 0) {
            used.add(q)
            groups.push({ kind, people: [p, q], slots: shared })
            continue
          }
          problems.push({
            shiftId: p.shift.id,
            kind,
            message: `No ${kind} time suits both ${p.shift.label ?? 'this person'} and ${q.shift.label ?? 'their partner'} inside the rules, so they are planned apart.`,
          })
        }
      }
      groups.push({ kind, people: [p], slots: slotsOf(p) as number[] })
    }
    return groups
  }

  const breakGroups = groupsFor('break')
  const mealGroups = groupsFor('meal')
  const fewestChoices = (a: Group, b: Group) =>
    a.slots.length - b.slots.length ||
    (a.people[0]?.shift.startMin ?? 0) - (b.people[0]?.shift.startMin ?? 0) ||
    (a.people[0]?.shift.id ?? '').localeCompare(b.people[0]?.shift.id ?? '')

  /** Puts a group at its cheapest time. An existing choice stays unless something is cheaper. */
  const place = (g: Group) => {
    for (const p of g.people) {
      const old = chosen[g.kind].get(p.shift.id)
      if (old !== undefined) mark(p, g.kind, old, -1)
    }
    const current = g.people[0] ? chosen[g.kind].get(g.people[0].shift.id) : undefined
    const total = (s: number) => g.people.reduce((sum, p) => sum + cost(p, g.kind, s), 0)
    let best = current !== undefined && g.slots.includes(current) ? current : (g.slots[0] as number)
    let bestCost = total(best)
    for (const s of g.slots) {
      const c = total(s)
      if (c < bestCost - 1e-9) {
        best = s
        bestCost = c
      }
    }
    for (const p of g.people) {
      chosen[g.kind].set(p.shift.id, best)
      mark(p, g.kind, best, 1)
    }
  }

  // 1. All the breaks first, the way you plan them by hand. The most hemmed-in choose first.
  for (const g of [...breakGroups].sort(fewestChoices)) place(g)
  // 2. Then the meals, each aiming for 2 hours after that person's break.
  for (const g of [...mealGroups].sort(fewestChoices)) place(g)
  // 3. Go back over each decision with everything else in place, until nothing improves.
  const snapshot = () => JSON.stringify([...chosen.break, ...chosen.meal])
  for (let round = 0; round < 4; round++) {
    const before = snapshot()
    for (const g of [...breakGroups, ...mealGroups]) place(g)
    if (snapshot() === before) break
  }

  // Build the answer and say why anything is off its ideal time.
  const windows = spikeWindows(input.spikes ?? [], R.spikeLength)
  const overlaps = (start: number, length: number) =>
    windows.find((w) => start < w.to && start + length > w.from)
  const entries: PlannedEntry[] = []
  for (const p of people) {
    const id = p.shift.id
    const b = chosen.break.get(id)
    const m = chosen.meal.get(id)
    const together = p.partner?.shift.label
      ? `Together with ${p.partner.shift.label}.`
      : 'Together with their partner.'
    const paired = (kind: Kind, start: number) =>
      p.partner !== null && chosen[kind].get(p.partner.shift.id) === start
    const idealMeal =
      b !== undefined ? Math.max(p.shift.startMin + R.meal.earliest, b + R.gap.ideal) : null
    if (b !== undefined) {
      let reason: string | null = null
      const spike = p.pool === 'none' ? undefined : overlaps(b, R.break.length)
      if (spike) reason = `During the ${clock(spike.from)} spike: no other time fits.`
      else if (b !== p.breakIdeal && p.pool !== 'none') {
        const hit = overlaps(p.breakIdeal, R.break.length)
        reason = paired('break', b)
          ? together
          : hit
            ? `Moved to stay out of the ${clock(hit.from)} spike.`
            : p.pool === 'sfs'
              ? 'Moved to keep SFS breaks apart.'
              : 'Moved to keep other breaks apart.'
      }
      entries.push({
        shiftId: id,
        kind: 'break',
        startMin: b,
        lengthMin: R.break.length,
        locked: p.fixedBreak !== null,
        // A pair always says so, even when they happen to be at their ideal time.
        reason: p.fixedBreak !== null ? null : (reason ?? (paired('break', b) ? together : null)),
      })
    }
    if (m !== undefined) {
      let reason: string | null = null
      const spike = p.pool === 'none' ? undefined : overlaps(m, R.meal.length)
      const target = idealMeal !== null ? nearest(p.mealSlots ?? [m], idealMeal) : m
      if (spike) reason = `During the ${clock(spike.from)} spike: no other time fits.`
      else if (p.pool !== 'none' && m !== target) {
        const hit = overlaps(target, R.meal.length)
        if (paired('meal', m)) reason = together
        else if (hit) reason = `Moved to stay out of the ${clock(hit.from)} spike.`
        else if (m % 30 !== 0) reason = 'Staggered off the half hour to avoid overlap.'
        else if (b !== undefined && m - b < R.gap.ideal)
          reason = 'Closer to the break than the 2 hour ideal.'
        else
          reason =
            p.pool === 'sfs' ? 'Moved to keep SFS meals apart.' : 'Moved to keep other meals apart.'
      }
      entries.push({
        shiftId: id,
        kind: 'meal',
        startMin: m,
        lengthMin: R.meal.length,
        locked: p.fixedMeal !== null,
        reason: p.fixedMeal !== null ? null : (reason ?? (paired('meal', m) ? together : null)),
      })
    }
  }
  entries.sort(
    (a, b) =>
      a.startMin - b.startMin || a.kind.localeCompare(b.kind) || a.shiftId.localeCompare(b.shiftId),
  )

  const poolOf = new Map(people.map((p) => [p.shift.id, p.pool]))
  const peak = (kind: Kind, pool: Pool) => {
    const row = grid()
    for (const e of entries)
      if (e.kind === kind && poolOf.get(e.shiftId) === pool)
        for (
          let q = Math.floor(e.startMin / QUARTER);
          q < Math.floor(e.startMin / QUARTER) + quarters(e.lengthMin);
          q++
        )
          row[q] = (row[q] ?? 0) + 1
    return Math.max(0, ...row)
  }
  const gapOf = (id: string) => {
    const b = chosen.break.get(id)
    const m = chosen.meal.get(id)
    return b !== undefined && m !== undefined ? m - b : null
  }
  return {
    entries,
    skipped,
    problems,
    stats: {
      peakBreaks: peak('break', 'floor'),
      peakMeals: peak('meal', 'floor'),
      sfsPeakBreaks: peak('break', 'sfs'),
      sfsPeakMeals: peak('meal', 'sfs'),
      inSpike: entries.filter(
        (e) => poolOf.get(e.shiftId) !== 'none' && overlaps(e.startMin, e.lengthMin),
      ).length,
      shortGaps: people.filter((p) => (gapOf(p.shift.id) ?? R.gap.ideal) < R.gap.ideal).length,
    },
  }
}
