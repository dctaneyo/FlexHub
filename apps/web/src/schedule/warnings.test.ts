import { describe, expect, it } from 'vitest'
import type { Member } from '../team/roster'
import type { EntryRow } from './model'
import { readIgnored, scheduleWarnings, writeIgnored } from './warnings'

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
const texts = (m: Member[], e: EntryRow[]) => scheduleWarnings(m, e).map((w) => w.text)
describe('scheduleWarnings', () => {
  it('says nothing when everything fits', () => {
    expect(texts([member()], [entry('b', 'break', h(8)), entry('m', 'meal', h(10, 30))])).toEqual(
      [],
    )
  })
  it('names who has no break or meal yet, and which', () => {
    expect(texts([member()], [])).toEqual(['Ren has no break or meal yet.'])
    expect(texts([member()], [entry('b', 'break', h(8))])).toEqual(['Ren has no meal yet.'])
  })
  it('says which break no longer fits, when, and why', () => {
    const early = member({ leftMin: h(11) })
    const out = texts([early], [entry('b', 'break', h(10)), entry('m', 'meal', h(10, 30))])
    expect(out).toHaveLength(2)
    expect(out[0]).toContain("Ren's break at 10:00a does not fit their hours, 6:00a to 11:00a.")
    expect(out[0]).toContain('Too late')
    // The meal is no longer needed on a shift that short.
    expect(out[1]).toBe(
      "Ren's meal at 10:30a is no longer needed: their shift is now 6:00a to 11:00a, under 6 hours.",
    )
  })
  it('says a break is no longer needed when the shift drops under 4 hours', () => {
    expect(texts([member({ leftMin: h(9) })], [entry('b', 'break', h(8, 30))])).toEqual([
      "Ren's break at 8:30a is no longer needed: the shift is under 4 hours.",
    ])
  })
  it('says when someone no longer needs one at all', () => {
    expect(texts([member({ callOut: true })], [entry('b', 'break', h(8))])).toEqual([
      "Ren's break at 8:00a is no longer needed: they called out.",
    ])
  })
  it('changes its id when the facts change, so an ignored warning can come back', () => {
    const a = scheduleWarnings([member({ leftMin: h(11) })], [entry('b', 'break', h(10))])[0]
    const b = scheduleWarnings([member({ leftMin: h(11, 15) })], [entry('b', 'break', h(10))])[0]
    expect(a?.id).not.toBe(b?.id)
  })
})
describe('the same break or meal twice', () => {
  it('says so, with both times, and that a rebuild keeps one', () => {
    const out = texts(
      [member()],
      [entry('b', 'break', h(8)), entry('m1', 'meal', h(10, 30)), entry('m2', 'meal', h(11, 30))],
    )
    expect(out).toEqual(['Ren has 2 meals, at 10:30a and 11:30a. Rebuild keeps one.'])
  })
})
describe('the ignore list', () => {
  it('round trips, and an empty list is nothing', () => {
    const ids = ['missing:a:meal', 'stale:x:480:360-540']
    expect([...readIgnored(writeIgnored(ids))]).toEqual(ids)
    expect(writeIgnored([])).toBeNull()
    expect(readIgnored(null).size).toBe(0)
  })
})
