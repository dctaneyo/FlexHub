import { describe, expect, it } from 'vitest'
import type { Member } from '../team/roster'
import type { EntryRow } from './model'
import { byArrival, carriedOver, dragTo, hourMarks, percent, timelineRange } from './span'

const member = (id: string, name: string, startMin: number, endMin: number): Member => ({
  id,
  personId: id,
  gridName: name,
  preferredName: '',
  employeeId: '',
  name,
  startMin,
  endMin,
  badges: [],
  isTl: false,
  callOut: false,
  sfs: false,
  training: false,
  partnerId: null,
  arrivedMin: null,
  leftMin: null,
})
const entry = (startMin: number, lengthMin = 15): EntryRow => ({
  id: 'e',
  shiftId: 'a',
  kind: 'break',
  startMin,
  lengthMin,
  locked: false,
  reason: null,
  takenAt: null,
})
describe('timelineRange', () => {
  it('runs on whole hours from the first start to the last end', () => {
    const r = timelineRange([member('a', 'Ren', 375, 870), member('b', 'Sam', 600, 1030)], [])
    expect(r).toEqual({ from: 360, to: 1080 })
  })
  it('stretches to hold a block set outside the shifts', () => {
    expect(timelineRange([member('a', 'Ren', 360, 870)], [entry(1100, 30)])).toEqual({
      from: 360,
      to: 1140,
    })
  })
  it('has a sensible day when nobody is working', () => {
    expect(timelineRange([], [])).toEqual({ from: 360, to: 1080 })
  })
})
describe('positions', () => {
  const range = { from: 360, to: 1080 }
  it('places a minute as a share of the width', () => {
    expect(percent(360, range)).toBe(0)
    expect(percent(720, range)).toBe(50)
  })
  it('marks every hour including the ends', () => {
    expect(hourMarks({ from: 360, to: 540 })).toEqual([360, 420, 480, 540])
  })
  it('snaps a drag to the quarter hour and keeps the block inside the day', () => {
    expect(dragTo(480, 6, 15, range)).toBe(480)
    expect(dragTo(480, 8, 15, range)).toBe(495)
    expect(dragTo(480, 22, 15, range)).toBe(495)
    expect(dragTo(480, -500, 15, range)).toBe(360)
    expect(dragTo(1000, 500, 30, range)).toBe(1050)
  })
  it('keeps a position on the page even for a time past the end', () => {
    expect(percent(1500, range)).toBe(100)
    expect(percent(300, range)).toBe(0)
  })
  it('orders people by arrival, then name', () => {
    const list = byArrival([
      member('c', 'Tia', 480, 900),
      member('b', 'Sam', 360, 870),
      member('a', 'Ann', 480, 900),
    ])
    expect(list.map((m) => m.name)).toEqual(['Sam', 'Ann', 'Tia'])
  })
})

describe('past midnight', () => {
  it('cuts the day at midnight, however late a shift runs', () => {
    expect(timelineRange([member('a', 'Ren', 1260, 1560)], [])).toEqual({ from: 1260, to: 1440 })
    expect(timelineRange([member('a', 'Ren', 360, 870)], [entry(1500)])).toEqual({
      from: 360,
      to: 900,
    })
  })
  it('starts the day at midnight when someone is still here from the day before', () => {
    expect(timelineRange([member('a', 'Ren', 480, 960)], [], true)).toEqual({ from: 0, to: 960 })
    expect(timelineRange([], [], true).from).toBe(0)
  })
  it('carries over people whose shift ran past midnight, with their entries shifted', () => {
    const overnight = member('a', 'Ren', 1260, 1560)
    const late = { ...entry(1500), shiftId: 'a', id: 'late' }
    const early = { ...entry(1300), shiftId: 'a', id: 'early' }
    const out = carriedOver(
      [overnight, member('b', 'Sam', 360, 870), { ...overnight, id: 'c', callOut: true }],
      [late, early],
    )
    expect(out).toHaveLength(1)
    expect(out[0]).toMatchObject({ id: 'a', endMin: 120 })
    expect(out[0]?.entries.map((e) => [e.id, e.startMin])).toEqual([['late', 60]])
  })
  it('uses the hours actually worked when they left early', () => {
    expect(carriedOver([{ ...member('a', 'Ren', 1260, 1560), leftMin: 1410 }], [])).toEqual([])
  })
})
