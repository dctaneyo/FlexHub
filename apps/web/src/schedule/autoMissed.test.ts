import { describe, expect, it } from 'vitest'
import type { Member } from '../team/roster'
import { mealsToAdd, missedBreaksToClear } from './autoMissed'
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
const entry = (
  id: string,
  kind: 'break' | 'meal',
  startMin: number,
  extra: Partial<EntryRow> = {},
): EntryRow => ({
  id,
  shiftId: 'a',
  kind,
  startMin,
  lengthMin: kind === 'break' ? 15 : 30,
  locked: false,
  reason: null,
  takenAt: null,
  ...extra,
})
const h = (hours: number, minutes = 0) => hours * 60 + minutes
const ids = (m: Member[], e: EntryRow[], now: number) =>
  missedBreaksToClear(m, e, now).map((x) => x.id)
describe('missedBreaksToClear', () => {
  const brk = entry('b', 'break', h(8))
  const meal = entry('m', 'meal', h(10, 30))
  it('clears a missed break once the meal is within the hour', () => {
    expect(ids([member()], [brk, meal], h(9, 30))).toEqual(['b'])
    expect(ids([member()], [brk, meal], h(9, 31))).toEqual(['b'])
  })
  it('leaves it as a question while the meal is more than an hour off', () => {
    expect(ids([member()], [brk, meal], h(9, 29))).toEqual([])
  })
  it('clears it once the meal is already due, or past', () => {
    expect(ids([member()], [brk, meal], h(10, 45))).toEqual(['b'])
  })
  it('does not touch a break that is only due, not missed', () => {
    expect(ids([member()], [brk, meal], h(8, 59))).toEqual([])
  })
  it('does not touch a break that was taken or skipped, and never touches a meal', () => {
    const taken = entry('b', 'break', h(8), { takenAt: 1 })
    const skipped = entry('b', 'break', h(8), { skippedAt: 1 })
    expect(ids([member()], [taken, meal], h(10))).toEqual([])
    expect(ids([member()], [skipped, meal], h(10))).toEqual([])
    expect(ids([member()], [meal], h(10))).toEqual([])
  })
  it('does nothing when the meal was already taken', () => {
    const had = entry('m', 'meal', h(10), { takenAt: 1 })
    expect(ids([member()], [brk, had], h(10, 30))).toEqual([])
  })
  it('ignores people who are called out, leads, or not on shift', () => {
    expect(ids([member({ callOut: true })], [brk, meal], h(10))).toEqual([])
    expect(ids([member({ isTl: true })], [brk, meal], h(10))).toEqual([])
    expect(ids([member()], [brk, meal], h(15))).toEqual([])
  })
})

describe('mealsToAdd', () => {
  const who = (m: Member[], e: EntryRow[], now: number) =>
    mealsToAdd(m, e, now).map((x) => [x.member.id, x.startMin])
  it('adds a meal for someone who owes one and has none, from 4 hours in', () => {
    expect(who([member()], [], h(9, 59))).toEqual([])
    expect(who([member()], [], h(10))).toEqual([['a', h(11, 30)]])
  })
  it('leaves people alone who already have a meal, taken or not', () => {
    expect(who([member()], [entry('m', 'meal', h(11))], h(12))).toEqual([])
    expect(who([member()], [entry('m', 'meal', h(11), { takenAt: 1 })], h(12))).toEqual([])
  })
  it('does not add for a short shift, a team leader, a call-out, or after the shift', () => {
    expect(who([member({ endMin: h(11) })], [], h(10, 30))).toEqual([])
    expect(who([member({ isTl: true })], [], h(12))).toEqual([])
    expect(who([member({ callOut: true })], [], h(12))).toEqual([])
    expect(who([member()], [], h(14, 30))).toEqual([])
  })
})
