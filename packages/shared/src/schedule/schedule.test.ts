import { describe, expect, it } from 'vitest'
import { SHIFTS } from './fixture'
import { BACK_WITH, BREAK, GAP, MEAL } from './rules'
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
