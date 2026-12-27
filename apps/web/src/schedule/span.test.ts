import { describe, expect, it } from 'vitest'
import type { Member } from '../team/roster'
import type { EntryRow } from './model'
import {
  byArrival,
  carriedCrew,
  carriedOver,
  dragTo,
  hourMarks,
  percent,
  timelineRange,
} from './span'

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
    expect(out[0]).toMatchObject({ id: 'a', startMin: -180, endMin: 120 })
    // The evening's ones too, before midnight, for the hours of the evening before.
    expect(out[0]?.entries.map((e) => [e.id, e.startMin])).toEqual([
      ['late', 60],
      ['early', -140],
    ])
  })
  it('uses the hours actually worked when they left early', () => {
    expect(carriedOver([{ ...member('a', 'Ren', 1260, 1560), leftMin: 1410 }], [])).toEqual([])
  })
})

describe('the night crew on the next day', () => {
  const overnight = member('a', 'Ren', 1260, 1560)
  it('moves their shift and entries into the new day, so 9p to 2a is -3h to 2a', () => {
    const late = { ...entry(1500), shiftId: 'a', id: 'late' }
    const early = { ...entry(1300), shiftId: 'a', id: 'early' }
    const out = carriedCrew([overnight, member('b', 'Sam', 360, 870)], [late, early])
    expect(out.members.map((m) => [m.id, m.startMin, m.endMin])).toEqual([['a', -180, 120]])
    // The evening's break is the day before's business, not this day's.
    expect(out.entries.map((e) => [e.id, e.startMin])).toEqual([['late', 60]])
  })
  it('keeps one that was started before midnight and is still going, and nothing else from before', () => {
    const going = { ...entry(1430, 30), shiftId: 'a', id: 'going', takenAt: 1 }
    const over = { ...entry(1380, 30), shiftId: 'a', id: 'over', takenAt: 1 }
    const undone = { ...entry(1430, 30), shiftId: 'a', id: 'undone' }
    const out = carriedCrew([overnight], [going, over, undone])
    expect(out.entries.map((e) => e.id)).toEqual(['going'])
  })
  it('moves actual arrival and early departure along with it', () => {
    const out = carriedCrew([{ ...overnight, arrivedMin: 1275, leftMin: 1500 }], [])
    expect(out.members[0]).toMatchObject({ arrivedMin: -165, leftMin: 60 })
  })
  it('leaves out people who are called out or already gone by midnight', () => {
    expect(carriedCrew([{ ...overnight, callOut: true }], []).members).toEqual([])
    expect(carriedCrew([{ ...overnight, leftMin: 1430 }], []).members).toEqual([])
  })
})
