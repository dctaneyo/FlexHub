import { describe, expect, it } from 'vitest'
import { fitsRules } from './check'
import { SHIFTS } from './fixture'
import { BACK_WITH, BREAK, DEFAULT_RULES, GAP, MEAL } from './rules'
import {
  buildSchedule,
  type PlannedEntry,
  type ScheduleShift,
  skipReason,
  spikeWindows,
} from './schedule'

const shift = (
  id: string,
  startMin: number,
  endMin: number,
  extra: Partial<ScheduleShift> = {},
): ScheduleShift => ({
  id,
  startMin,
  endMin,
  isTl: false,
  callOut: false,
  ...extra,
})
const day = SHIFTS.map(([startMin, endMin, isTl], i) => shift(`s${i}`, startMin, endMin, { isTl }))
const h = (hours: number, minutes = 0) => hours * 60 + minutes

/** The hard rules, checked on every entry of any schedule. */
function expectRulesHold(shifts: readonly ScheduleShift[], entries: readonly PlannedEntry[]) {
  const byId = new Map(shifts.map((s) => [s.id, s]))
  for (const e of entries) {
    const s = byId.get(e.shiftId) as ScheduleShift
    const into = e.startMin - s.startMin
    expect(e.startMin % 15, `${e.kind} of ${e.shiftId} is on a quarter hour`).toBe(0)
    expect(e.startMin + e.lengthMin, 'back with an hour left').toBeLessThanOrEqual(
      s.endMin - BACK_WITH,
    )
    if (e.kind === 'break') {
      expect(into).toBeGreaterThanOrEqual(BREAK.earliest)
      expect(into).toBeLessThanOrEqual(BREAK.latest)
      expect(e.lengthMin).toBe(15)
    } else {
      expect(into).toBeGreaterThanOrEqual(MEAL.earliest)
      expect(into).toBeLessThanOrEqual(MEAL.latest)
      expect(e.lengthMin).toBe(30)
    }
  }
}

describe('skipReason', () => {
  it('skips someone working in another work center, ahead of every other reason', () => {
    expect(skipReason(shift('a', h(6), h(14), { otherCenter: true }))).toBe('other-center')
    expect(skipReason(shift('a', h(6), h(14), { otherCenter: true, isTl: true }))).toBe(
      'other-center',
    )
    expect(skipReason(shift('a', h(6), h(14), { otherCenter: false }))).toBeNull()
  })
  it('plans nothing for them and nothing around them', () => {
    const result = buildSchedule({
      shifts: [shift('a', h(6), h(14)), shift('b', h(6), h(14), { otherCenter: true })],
    })
    expect(result.entries.every((e) => e.shiftId === 'a')).toBe(true)
    expect(result.skipped).toEqual([{ shiftId: 'b', reason: 'other-center' }])
  })
  it('skips team leads, call-outs, self-scheduling hours and short shifts', () => {
    expect(skipReason(shift('a', h(6), h(14), { isTl: true }))).toBe('team-lead')
    expect(skipReason(shift('a', h(6), h(14), { callOut: true }))).toBe('called-out')
    expect(skipReason(shift('a', h(1), h(8, 30)))).toBe('self-scheduled')
    expect(skipReason(shift('a', h(2, 45), h(10)))).toBe('self-scheduled')
    expect(skipReason(shift('a', h(3), h(7)))).toBeNull()
    expect(skipReason(shift('a', h(21, 45), h(23, 45)))).toBe('under-4-hours')
    expect(skipReason(shift('a', h(22), h(26)))).toBe('self-scheduled')
    expect(skipReason(shift('a', h(6), h(9, 45)))).toBe('under-4-hours')
    expect(skipReason(shift('a', h(6), h(10)))).toBeNull()
  })
})

describe('spikeWindows', () => {
  it('lasts an hour unless the next spike starts sooner', () => {
    expect(
      spikeWindows([
        { startMin: h(14), delta: 5 },
        { startMin: h(10), delta: 15 },
        { startMin: h(10, 30), delta: 3 },
      ]),
    ).toEqual([
      { from: h(10), to: h(10, 30), delta: 15 },
      { from: h(10, 30), to: h(11, 30), delta: 3 },
      { from: h(14), to: h(15), delta: 5 },
    ])
  })
})

describe('buildSchedule: one shift', () => {
  it('puts an 8 hour shift’s break at 2:00 in and meal 2 hours after it', () => {
    const r = buildSchedule({ shifts: [shift('a', h(7), h(15, 30))] })
    expect(r.entries.map((e) => [e.kind, e.startMin, e.reason])).toEqual([
      ['break', h(9), null],
      ['meal', h(11), null],
    ])
  })
  it('gives a 4 hour shift a break and no meal, aimed at the middle', () => {
    const r = buildSchedule({ shifts: [shift('a', h(9), h(13))] })
    expect(r.entries).toHaveLength(1)
    expect(r.entries[0]).toMatchObject({ kind: 'break' })
    // 4 hours: the middle is 11:00, and the break must still be back with an hour left (by 12:00).
    expect(r.entries[0]?.startMin).toBeGreaterThanOrEqual(h(10, 45))
    expect(r.entries[0]?.startMin).toBeLessThanOrEqual(h(11, 45))
  })
  it('aims a 5.5 hour shift’s break at the middle of the shift, not 2 hours in', () => {
    const r = buildSchedule({ shifts: [shift('a', h(10), h(15, 30))] })
    // Middle of 10:00 to 15:30 is 12:45; the break starts 7.5 minutes earlier, snapped to 12:45.
    expect(r.entries[0]?.startMin).toBe(h(12, 45) - (h(12, 45) % 15))
    expect(r.entries.some((e) => e.kind === 'meal')).toBe(false)
  })
  it('gives a 6 hour shift a meal that starts before the 6 hour mark', () => {
    const r = buildSchedule({ shifts: [shift('a', h(8), h(14))] })
    const meal = r.entries.find((e) => e.kind === 'meal')
    expect(meal).toBeDefined()
    expect((meal?.startMin ?? 0) - h(8)).toBeLessThanOrEqual(h(4, 30))
    expectRulesHold([shift('a', h(8), h(14))], r.entries)
  })
  it('plans nothing for a team lead, a call-out or someone who schedules themselves', () => {
    const r = buildSchedule({
      shifts: [
        shift('tl', h(6), h(15), { isTl: true }),
        shift('out', h(6), h(15), { callOut: true }),
        shift('early', h(1), h(9)),
      ],
    })
    expect(r.entries).toEqual([])
    expect(r.skipped.map((s) => s.reason).sort()).toEqual([
      'called-out',
      'self-scheduled',
      'team-lead',
    ])
  })
})

describe('buildSchedule: spikes', () => {
  it('moves a break out of a spike when the window allows it', () => {
    const only = [shift('a', h(7), h(15, 30))]
    const calm = buildSchedule({ shifts: only })
    const spiked = buildSchedule({ shifts: only, spikes: [{ startMin: h(9), delta: 15 }] })
    const b = spiked.entries.find((e) => e.kind === 'break') as PlannedEntry
    expect(calm.entries[0]?.startMin).toBe(h(9))
    expect(b.startMin + 15 <= h(9) || b.startMin >= h(10)).toBe(true)
    expect(b.reason).toMatch(/spike/)
    expect(spiked.stats.inSpike).toBe(0)
  })
  it('uses a spike as a last resort, and says so', () => {
    // The break window is 8:45 to 10:00 only; one spike covers all of it.
    const r = buildSchedule({
      shifts: [shift('a', h(7), h(15, 30))],
      spikes: [
        { startMin: h(8, 30), delta: 5 },
        { startMin: h(9, 30), delta: 5 },
        { startMin: h(10, 30), delta: 5 },
      ],
    })
    expect(r.stats.inSpike).toBeGreaterThan(0)
    expect(r.entries.find((e) => e.kind === 'break')?.reason).toMatch(/no other time fits/)
  })
})

describe('buildSchedule: locked entries', () => {
  it('leaves them where they are and plans the rest around them', () => {
    const shifts = [shift('a', h(7), h(15, 30)), shift('b', h(7), h(15, 30))]
    const r = buildSchedule({
      shifts,
      locked: [{ shiftId: 'a', kind: 'break', startMin: h(9), lengthMin: 15 }],
    })
    const a = r.entries.find((e) => e.shiftId === 'a' && e.kind === 'break')
    const b = r.entries.find((e) => e.shiftId === 'b' && e.kind === 'break')
    expect(a).toMatchObject({ startMin: h(9), locked: true, reason: null })
    expect(b?.startMin).not.toBe(h(9))
  })
})

describe('buildSchedule: a real day (67 team members)', () => {
  const result = buildSchedule({ shifts: day })
  const planned = day.filter((s) => !skipReason(s))

  it('plans a break for everyone who works 4 hours or more, and a meal for 6 hours or more', () => {
    for (const s of planned) {
      const mine = result.entries.filter((e) => e.shiftId === s.id)
      expect(
        mine.some((e) => e.kind === 'break'),
        `break for ${s.id}`,
      ).toBe(true)
      const needsMeal = s.endMin - s.startMin >= 6 * 60
      expect(
        mine.some((e) => e.kind === 'meal'),
        `meal for ${s.id}`,
      ).toBe(needsMeal)
    }
    expect(result.problems).toEqual([])
  })
  it('follows every hard rule for every entry', () => {
    expectRulesHold(day, result.entries)
  })
  it('keeps people off the floor to a few at a time', () => {
    expect(result.stats.peakBreaks).toBeLessThanOrEqual(4)
    expect(result.stats.peakMeals).toBeLessThanOrEqual(3)
  })
  it('gives the same answer every time', () => {
    expect(buildSchedule({ shifts: day })).toEqual(result)
  })
  it('keeps meals 2 hours after the break for most people', () => {
    const withMeal = planned.filter((s) => s.endMin - s.startMin >= 360)
    const gaps = withMeal.map((s) => {
      const b = result.entries.find((e) => e.shiftId === s.id && e.kind === 'break') as PlannedEntry
      const m = result.entries.find((e) => e.shiftId === s.id && e.kind === 'meal') as PlannedEntry
      return m.startMin - b.startMin
    })
    for (const gap of gaps) expect(gap).toBeGreaterThanOrEqual(GAP.minimum - 30)
    expect(gaps.filter((g) => g >= GAP.minimum).length / gaps.length).toBeGreaterThan(0.9)
  })
  it('stays clear of spikes when there is room, and stays within the rules while doing it', () => {
    const spikes = [
      { startMin: h(10), delta: 15 },
      { startMin: h(17), delta: 10 },
    ]
    const spiked = buildSchedule({ shifts: day, spikes })
    expectRulesHold(day, spiked.entries)
    expect(spiked.stats.inSpike).toBeLessThan(
      buildSchedule({ shifts: day }).entries.filter(
        (e) => e.startMin < h(11) && e.startMin + e.lengthMin > h(10),
      ).length + 3,
    )
    expect(spiked.stats.inSpike).toBeLessThanOrEqual(3)
  })
})

describe('buildSchedule: any day', () => {
  it('always follows the hard rules, whatever the shifts', () => {
    let seed = 99
    const random = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296
      return seed / 4294967296
    }
    for (let round = 0; round < 40; round++) {
      const shifts = Array.from({ length: 5 + Math.floor(random() * 50) }, (_, i) => {
        const start = h(3) + Math.floor(random() * 76) * 15
        const length = h(4) + Math.floor(random() * 25) * 15
        return shift(`r${i}`, start, start + length)
      })
      const spikes = Array.from({ length: Math.floor(random() * 4) }, () => ({
        startMin: h(5) + Math.floor(random() * 56) * 15,
        delta: 1 + Math.floor(random() * 20),
      }))
      const r = buildSchedule({ shifts, spikes })
      expectRulesHold(shifts, r.entries)
      for (const s of shifts) {
        if (skipReason(s)) continue
        const kinds = r.entries.filter((e) => e.shiftId === s.id).map((e) => e.kind)
        const problem = r.problems.filter((p) => p.shiftId === s.id).map((p) => p.kind)
        expect([...kinds, ...problem].filter((k) => k === 'break')).toHaveLength(1)
      }
    }
  })
})

const at = (r: ReturnType<typeof buildSchedule>, id: string, kind: 'break' | 'meal') =>
  r.entries.find((e) => e.shiftId === id && e.kind === kind)

describe('buildSchedule: meals on the half hour', () => {
  it('starts a lone meal at :00 or :30 even when the break leaves the ideal gap on a quarter', () => {
    const r = buildSchedule({
      shifts: [shift('a', h(7), h(15, 30))],
      locked: [{ shiftId: 'a', kind: 'break', startMin: h(9, 15), lengthMin: 15 }],
    })
    const meal = at(r, 'a', 'meal')?.startMin as number
    expect(meal % 30).toBe(0)
    // 2 hours after 9:15 is 11:15; the half hour either side is close enough.
    expect(Math.abs(meal - h(11, 15))).toBeLessThanOrEqual(15)
  })
  it('keeps meals apart when there is room, all on the half hour', () => {
    const four = Array.from({ length: 4 }, (_, i) => shift(`p${i}`, h(6), h(14, 30)))
    const r = buildSchedule({ shifts: four })
    const starts = r.entries.filter((e) => e.kind === 'meal').map((e) => e.startMin)
    expect(starts.every((m) => m % 30 === 0)).toBe(true)
    expect(r.stats.peakMeals).toBe(1)
  })
  it('never sends two people to meal together on a normal day: overlap is 15 minutes at most', () => {
    const r = buildSchedule({ shifts: day })
    const starts = r.entries.filter((e) => e.kind === 'meal').map((e) => e.startMin)
    expect(new Set(starts).size).toBe(starts.length)
  })
  it('staggers by 15 minutes when meals cannot all be apart', () => {
    const five = Array.from({ length: 5 }, (_, i) => shift(`p${i}`, h(6), h(14, 30)))
    const r = buildSchedule({ shifts: five })
    const starts = r.entries.filter((e) => e.kind === 'meal').map((e) => e.startMin)
    expect(new Set(starts).size).toBe(5)
    expect(r.stats.peakMeals).toBe(2)
    expectRulesHold(five, r.entries)
  })
  it('still staggers off the half hour when that is the only way to avoid overlap', () => {
    // A 6 hour shift from 7:15 can start its meal at 11:15, 11:30 or 11:45: only one is a half hour.
    const three = Array.from({ length: 3 }, (_, i) => shift(`p${i}`, h(7, 15), h(13, 15)))
    const r = buildSchedule({ shifts: three })
    const starts = r.entries.filter((e) => e.kind === 'meal').map((e) => e.startMin)
    expect(starts.some((m) => m % 30 !== 0)).toBe(true)
    expect(r.stats.peakMeals).toBeLessThanOrEqual(2)
    expect(
      r.entries.filter((e) => e.kind === 'meal' && e.reason?.includes('Staggered')).length,
    ).toBeGreaterThan(0)
    expectRulesHold(three, r.entries)
  })
})

describe('buildSchedule: linked pairs (a trainer and a trainee)', () => {
  const pair = [
    shift('trainer', h(7), h(15, 30), { partnerId: 'trainee', label: 'Sam' }),
    shift('trainee', h(7, 30), h(16), { label: 'Ren' }),
  ]
  it('takes the break and the meal at the same time, inside both people’s rules', () => {
    const r = buildSchedule({ shifts: pair })
    for (const kind of ['break', 'meal'] as const)
      expect(at(r, 'trainer', kind)?.startMin).toBe(at(r, 'trainee', kind)?.startMin)
    expectRulesHold(pair, r.entries)
    // Each says who they are with.
    expect(at(r, 'trainer', 'break')?.reason).toBe('Together with Ren.')
    expect(at(r, 'trainee', 'meal')?.reason).toBe('Together with Sam.')
  })
  it('works whichever of the two names the other', () => {
    const swapped = [
      shift('trainer', h(7), h(15, 30), { label: 'Sam' }),
      shift('trainee', h(7, 30), h(16), { partnerId: 'trainer', label: 'Ren' }),
    ]
    const r = buildSchedule({ shifts: swapped })
    expect(at(r, 'trainer', 'break')?.startMin).toBe(at(r, 'trainee', 'break')?.startMin)
  })
  it('says so when the time was chosen to keep them together', () => {
    const crowd = [...Array.from({ length: 6 }, (_, i) => shift(`x${i}`, h(7), h(15, 30))), ...pair]
    const r = buildSchedule({ shifts: crowd })
    const reasons = [at(r, 'trainer', 'break')?.reason, at(r, 'trainee', 'break')?.reason]
    expect(at(r, 'trainer', 'break')?.startMin).toBe(at(r, 'trainee', 'break')?.startMin)
    expect(reasons.filter(Boolean).every((x) => /Together with|Moved/.test(x as string))).toBe(true)
  })
  it('plans them apart, validly, when no time suits both, and says why', () => {
    const apart = [
      shift('trainer', h(6), h(14, 30), { partnerId: 'trainee', label: 'Sam' }),
      shift('trainee', h(10), h(18, 30), { label: 'Ren' }),
    ]
    const r = buildSchedule({ shifts: apart })
    expectRulesHold(apart, r.entries)
    expect(at(r, 'trainer', 'break')?.startMin).not.toBe(at(r, 'trainee', 'break')?.startMin)
    expect(r.problems.some((p) => /suits both/.test(p.message))).toBe(true)
  })
  it('goes with a partner’s break that was set by hand, when that is allowed', () => {
    const r = buildSchedule({
      shifts: pair,
      locked: [{ shiftId: 'trainer', kind: 'break', startMin: h(9, 30), lengthMin: 15 }],
    })
    expect(at(r, 'trainee', 'break')?.startMin).toBe(h(9, 30))
  })
  it('keeps pairs together on a full day without breaking any rule', () => {
    const links: Array<[string, string]> = [
      ['s9', 's10'],
      ['s11', 's12'],
      ['s14', 's16'],
      ['s27', 's28'],
    ]
    const linked = day.map((s) => {
      const link = links.find(([a]) => a === s.id)
      return link ? { ...s, partnerId: link[1] } : s
    })
    const r = buildSchedule({ shifts: linked })
    for (const [a, b] of links)
      for (const kind of ['break', 'meal'] as const) {
        const first = at(r, a, kind)
        const second = at(r, b, kind)
        // A 5.5 hour shift has no meal, so there is nothing for its partner's meal to line up with.
        if (first && second) expect(first.startMin, `${a} and ${b} ${kind}`).toBe(second.startMin)
      }
    expect(at(r, 's14', 'break')?.startMin).toBe(at(r, 's16', 'break')?.startMin)
    expectRulesHold(linked, r.entries)
    expect(r.problems).toEqual([])
  })
})

describe('buildSchedule: Workday training', () => {
  const floor = Array.from({ length: 4 }, (_, i) => shift(`f${i}`, h(7), h(15, 30)))
  const trainee = shift('t', h(7), h(15, 30), { training: true })
  it('does not push anyone else around, however many are in training', () => {
    const without = buildSchedule({ shifts: floor })
    const withTrainees = buildSchedule({
      shifts: [...floor, trainee, shift('t2', h(7), h(15, 30), { training: true })],
    })
    for (const e of without.entries)
      expect(at(withTrainees, e.shiftId, e.kind)?.startMin).toBe(e.startMin)
  })
  it('is not counted as someone off the floor', () => {
    const r = buildSchedule({ shifts: [trainee, shift('t2', h(7), h(15, 30), { training: true })] })
    expect(r.stats.peakBreaks).toBe(0)
    expect(r.stats.peakMeals).toBe(0)
  })
  it('goes at the ideal time even in a spike, since they are not on the floor', () => {
    const r = buildSchedule({ shifts: [trainee], spikes: [{ startMin: h(9), delta: 15 }] })
    expect(at(r, 't', 'break')).toMatchObject({ startMin: h(9), reason: null })
    expect(r.stats.inSpike).toBe(0)
  })
  it('still follows every rule', () => {
    const r = buildSchedule({ shifts: [trainee] })
    expectRulesHold([trainee], r.entries)
  })
})

describe('buildSchedule: the SFS team', () => {
  const same = (id: string, extra: Partial<ScheduleShift> = {}) => shift(id, h(7), h(15, 30), extra)
  it('lets SFS go at the same time as the floor team', () => {
    const shifts = [same('f0'), same('f1'), same('f2'), same('s0', { sfs: true })]
    const r = buildSchedule({ shifts })
    // The SFS member takes the ideal 9:00 even though a floor team member is on break then too.
    expect(at(r, 's0', 'break')?.startMin).toBe(h(9))
    expect(
      r.entries.filter(
        (e) => e.kind === 'break' && e.shiftId.startsWith('f') && e.startMin === h(9),
      ).length,
    ).toBeGreaterThanOrEqual(1)
  })
  it('keeps SFS team members apart from each other', () => {
    const shifts = [same('s0', { sfs: true }), same('s1', { sfs: true }), same('s2', { sfs: true })]
    const r = buildSchedule({ shifts })
    expect(r.stats.sfsPeakBreaks).toBe(1)
    expect(r.stats.sfsPeakMeals).toBe(1)
  })
  it('lowers the floor’s crowding when part of the team is SFS', () => {
    const everyone = Array.from({ length: 8 }, (_, i) => same(`p${i}`))
    const mixed = everyone.map((s, i) => (i < 3 ? { ...s, sfs: true } : s))
    const plain = buildSchedule({ shifts: everyone })
    const withSfs = buildSchedule({ shifts: mixed })
    expect(withSfs.stats.peakBreaks).toBeLessThanOrEqual(plain.stats.peakBreaks)
    expect(withSfs.stats.peakMeals).toBeLessThanOrEqual(plain.stats.peakMeals)
    // More of the breaks can sit at the ideal time when SFS is not competing for it.
    const atIdeal = (r: ReturnType<typeof buildSchedule>) =>
      r.entries.filter((e) => e.kind === 'break' && e.startMin === h(9)).length
    expect(atIdeal(withSfs)).toBeGreaterThanOrEqual(atIdeal(plain))
    expectRulesHold(mixed, withSfs.entries)
  })
  it('works on a full day and every rule still holds', () => {
    const sfsDay = day.map((s, i) => (i % 5 === 0 ? { ...s, sfs: true } : s))
    const r = buildSchedule({ shifts: sfsDay, spikes: [{ startMin: h(10), delta: 10 }] })
    expectRulesHold(sfsDay, r.entries)
    expect(r.problems).toEqual([])
    expect(r.stats.sfsPeakBreaks).toBeLessThanOrEqual(2)
  })
})

describe('buildSchedule: rules you can change', () => {
  it('follows different numbers when given them', () => {
    const rules = {
      ...DEFAULT_RULES,
      break: { ...DEFAULT_RULES.break, ideal: 150, earliest: 120, latest: 210 },
    }
    const r = buildSchedule({ shifts: [shift('a', h(7), h(15, 30))], rules })
    expect(at(r, 'a', 'break')?.startMin).toBe(h(9, 30))
  })
  it('moves who schedules themselves when the cutoffs change', () => {
    const early = shift('a', h(4), h(12))
    expect(skipReason(early)).toBeNull()
    const rules = { ...DEFAULT_RULES, selfSchedule: { before: h(5), from: h(22) } }
    expect(skipReason(early, rules)).toBe('self-scheduled')
  })
  it('judges a short shift by the changed minimum', () => {
    const rules = { ...DEFAULT_RULES, break: { ...DEFAULT_RULES.break, minShift: h(5) } }
    expect(skipReason(shift('a', h(9), h(13, 30)), rules)).toBe('under-4-hours')
    expect(skipReason(shift('a', h(9), h(13, 30)))).toBeNull()
  })
})

describe('buildSchedule: rebuilding part way through the day', () => {
  const crew = Array.from({ length: 4 }, (_, i) => shift(`c${i}`, h(7), h(15, 30)))
  it('places nothing before the time given', () => {
    const r = buildSchedule({ shifts: crew, notBefore: h(10) })
    for (const e of r.entries) expect(e.startMin).toBeGreaterThanOrEqual(h(10))
    expectRulesHold(crew, r.entries)
  })
  it('says so when a window has already gone by', () => {
    const r = buildSchedule({ shifts: [shift('a', h(7), h(15, 30))], notBefore: h(11) })
    expect(r.entries.find((e) => e.kind === 'break')).toBeUndefined()
    expect(r.problems.some((p) => p.kind === 'break' && /left/.test(p.message))).toBe(true)
  })
  it('leaves a break that was taken exactly where it was, and plans the rest around it', () => {
    const r = buildSchedule({
      shifts: crew,
      notBefore: h(9, 15),
      locked: [{ shiftId: 'c0', kind: 'break', startMin: h(9), lengthMin: 15 }],
    })
    expect(at(r, 'c0', 'break')).toMatchObject({ startMin: h(9), locked: true })
    expect(at(r, 'c1', 'break')?.startMin).toBeGreaterThanOrEqual(h(9, 15))
  })
})

describe('fitsRules', () => {
  const s = { startMin: h(7), endMin: h(15, 30) }
  it('is true for what the rules allow and false for anything outside them', () => {
    expect(fitsRules({ kind: 'break', startMin: h(9), lengthMin: 15 }, s)).toBe(true)
    expect(fitsRules({ kind: 'break', startMin: h(8), lengthMin: 15 }, s)).toBe(false)
    expect(fitsRules({ kind: 'break', startMin: h(9, 5), lengthMin: 15 }, s)).toBe(false)
    expect(fitsRules({ kind: 'meal', startMin: h(14), lengthMin: 30 }, s)).toBe(false)
    expect(fitsRules({ kind: 'meal', startMin: h(11), lengthMin: 30 }, s)).toBe(true)
  })
  it('does not mind a spike or a short gap', () => {
    expect(fitsRules({ kind: 'break', startMin: h(9), lengthMin: 15 }, s)).toBe(true)
  })
})
