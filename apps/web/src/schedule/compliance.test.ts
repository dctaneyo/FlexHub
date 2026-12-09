import { describe, expect, it } from 'vitest'
import type { Member } from '../team/roster'
import { mealCompliance, mealComplianceFor } from './compliance'
import type { EntryRow } from './model'

const member = (extra: Partial<Member> = {}): Member => ({
  id: 'a',
  personId: 'p-a',
  gridName: 'Ren',
  preferredName: '',
  employeeId: '',
  name: 'Ren',
  startMin: 360,
  endMin: 870,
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
const meal = (extra: Partial<EntryRow> = {}): EntryRow => ({
  id: 'm',
  shiftId: 'a',
  kind: 'meal',
  startMin: 600,
  lengthMin: 30,
  locked: false,
  reason: null,
  takenAt: null,
  ...extra,
})
const h = (hours: number, minutes = 0) => hours * 60 + minutes
describe('meal compliance', () => {
  it('starts at 5.75 hours into the shift and names the 6 hour mark', () => {
    expect(mealComplianceFor(member(), [meal()], h(11, 44))).toBeNull()
    expect(mealComplianceFor(member(), [meal()], h(11, 45))).toEqual({ markMin: h(12) })
    expect(mealComplianceFor(member(), [meal()], h(13))).toEqual({ markMin: h(12) })
  })
  it('counts from when they actually started', () => {
    expect(mealComplianceFor(member({ arrivedMin: h(6, 30) }), [meal()], h(12, 14))).toBeNull()
    expect(mealComplianceFor(member({ arrivedMin: h(6, 30) }), [meal()], h(12, 15))).toEqual({
      markMin: h(12, 30),
    })
  })
  it('stops once the meal is taken, and never counts a skipped meal as taken', () => {
    expect(mealComplianceFor(member(), [meal({ takenAt: 1 })], h(12))).toBeNull()
    expect(mealComplianceFor(member(), [meal({ skippedAt: 1 })], h(12))).toEqual({ markMin: h(12) })
  })
  it('needs a meal to be owed, and someone on shift who is not a lead or called out', () => {
    expect(mealComplianceFor(member({ isTl: true }), [meal()], h(12))).toBeNull()
    expect(mealComplianceFor(member({ callOut: true }), [meal()], h(12))).toBeNull()
    expect(mealComplianceFor(member(), [meal()], h(15))).toBeNull()
  })
  it('is owed to someone who needs a meal and has none on the schedule, without writing one', () => {
    expect(mealComplianceFor(member(), [], h(12))).toEqual({ markMin: h(12) })
    // Not for a lead, someone called out, or a shift too short to need one.
    expect(mealComplianceFor(member({ isTl: true }), [], h(12))).toBeNull()
    expect(mealComplianceFor(member({ callOut: true }), [], h(12))).toBeNull()
    expect(mealComplianceFor(member({ endMin: h(11, 50) }), [], h(11, 46))).toBeNull()
    // And once it is taken, it is not owed.
    expect(mealComplianceFor(member(), [meal({ takenAt: 1 })], h(12))).toBeNull()
  })
  it('lists the earliest 6 hour marks first', () => {
    const b = member({ id: 'b', name: 'Sam', startMin: h(5) })
    const out = mealCompliance([member(), b], [meal(), meal({ id: 'n', shiftId: 'b' })], h(12))
    expect(out.map((i) => i.member.name)).toEqual(['Sam', 'Ren'])
  })
})
