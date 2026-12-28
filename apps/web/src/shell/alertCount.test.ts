import { DEFAULT_RULES } from '@flexhub/shared'
import { describe, expect, it } from 'vitest'
import type { Batch } from '../batches/timer'
import { DEFAULT_LIMITS } from '../batches/timer'
import type { EntryRow } from '../schedule/model'
import type { Member } from '../team/roster'
import { countAlerts } from './alertCount'

const member = (id: string, extra: Partial<Member> = {}): Member => ({
  id,
  personId: `p-${id}`,
  gridName: id,
  preferredName: '',
  employeeId: '',
  name: id,
  startMin: 420,
  endMin: 930,
  badges: [],
  isTl: false,
  callOut: false,
  sfs: false,
  training: false,
  partnerId: null,
  arrivedMin: null,
  leftMin: null,
  ...extra,
})
const entry = (
  id: string,
  shiftId: string,
  startMin: number,
  extra: Partial<EntryRow> = {},
): EntryRow => ({
  id,
  shiftId,
  kind: 'break',
  startMin,
  lengthMin: 15,
  locked: false,
  reason: null,
  takenAt: null,
  ...extra,
})
const today = '2026-12-06'
const at = (h: number, m = 0, s = 0) => new Date(2026, 11, 6, h, m, s).getTime()
const min = (n: number) => n * 60_000
const base = { today, rules: DEFAULT_RULES, limits: DEFAULT_LIMITS }

describe('countAlerts', () => {
  const crew = [member('a'), member('b'), member('c')]

  it('lists everyone at 5.75 hours into their shift with a meal not taken, with the 6 hour mark', () => {
    const meal = (shiftId: string, extra: Partial<EntryRow> = {}) => ({
      ...entry(`m-${shiftId}`, shiftId, 11 * 60, extra),
      kind: 'meal' as const,
      lengthMin: 30,
    })
    const r = countAlerts({
      ...base,
      members: crew,
      // Shifts start at 7:00a, so 5.75 hours in is 12:45p and the 6 hour mark is 1:00p.
      entries: [meal('a'), meal('b', { takenAt: at(12, 0) })],
      batches: [],
      now: at(12, 50),
    })
    // c has no meal on the schedule at all, and needs one, so it is owed as well.
    // With what Send Meal needs: their shift, and the meal to mark taken (none for c).
    expect(r.compliance).toEqual([
      { name: 'a', markMin: 13 * 60, shiftId: 'a', mealId: 'm-a' },
      { name: 'c', markMin: 13 * 60, shiftId: 'c', mealId: null },
    ])
  })
  it('counts breaks and meals that are due, and how many are well late', () => {
    const r = countAlerts({
      ...base,
      members: crew,
      entries: [entry('1', 'a', 8 * 60 + 40), entry('2', 'b', 9 * 60), entry('3', 'c', 10 * 60)],
      batches: [],
      now: at(9, 5),
    })
    expect(r).toMatchObject({ due: 2, dueLate: 1 })
  })

  it('counts running batches at the yellow limit and over, one per person', () => {
    const batch = (
      id: string,
      shiftId: string,
      startedAt: number,
      stoppedAt: number | null,
    ): Batch => ({ id, shiftId, startedAt, stoppedAt })
    const now = at(10)
    const r = countAlerts({
      ...base,
      members: crew,
      entries: [],
      batches: [
        batch('1', 'a', now - min(26), null),
        batch('2', 'b', now - min(31), null),
        batch('3', 'b', now - min(5), null),
        batch('4', 'c', now - min(40), now - min(10)),
      ],
      now,
    })
    expect(r).toMatchObject({ watch: 1, over: 1 })
  })

  it('stays quiet when there is nothing, and for people who are not on the floor', () => {
    const lead = member('l', { isTl: true })
    const out = member('o', { callOut: true })
    const now = at(9, 30)
    const r = countAlerts({
      ...base,
      members: [lead, out],
      entries: [entry('1', 'l', 9 * 60), entry('2', 'o', 9 * 60)],
      batches: [{ id: 'b', shiftId: 'l', startedAt: now - min(40), stoppedAt: null }],
      now,
    })
    expect(r).toEqual({ due: 0, dueLate: 0, watch: 0, over: 0, compliance: [] })
  })

  it('has no due count when the day is not today', () => {
    const r = countAlerts({
      ...base,
      today: '2026-12-01',
      members: crew,
      entries: [entry('1', 'a', 8 * 60)],
      batches: [],
      now: at(9),
    })
    expect(r.due).toBe(0)
  })
})
