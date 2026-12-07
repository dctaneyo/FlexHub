import { describe, expect, it } from 'vitest'
import type { Member } from '../team/roster'
import { awayNow, dueNow, lateText } from './due'
import type { EntryRow } from './model'

const member = (id: string, name: string, extra: Partial<Member> = {}): Member => ({
  id,
  personId: `p-${id}`,
  gridName: name,
  preferredName: '',
  employeeId: '',
  name,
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
  kind: 'break' | 'meal',
  startMin: number,
  extra: Partial<EntryRow> = {},
): EntryRow => ({
  id,
  shiftId,
  kind,
  startMin,
  lengthMin: kind === 'break' ? 15 : 30,
  locked: false,
  reason: null,
  takenAt: null,
  ...extra,
})
const h = (hours: number, minutes = 0) => hours * 60 + minutes

describe('dueNow', () => {
  const ren = member('a', 'Ren')
  const sam = member('b', 'Sam')
  const all = [ren, sam]

  it('lists what is at or past its time as due, oldest first, and the next half hour as soon', () => {
    const r = dueNow(
      all,
      [
        entry('1', 'a', 'break', h(9)),
        entry('2', 'b', 'break', h(8, 45)),
        entry('3', 'a', 'meal', h(9, 20)),
        entry('4', 'b', 'meal', h(11)),
      ],
      h(9, 5),
      undefined,
    )
    expect(r.due.map((d) => d.entry.id)).toEqual(['2', '1'])
    expect(r.due.map((d) => d.lateBy)).toEqual([20, 5])
    expect(r.soon.map((d) => d.entry.id)).toEqual(['3'])
    expect(r.total).toBe(4)
  })

  it('leaves out what was taken, and counts it', () => {
    const r = dueNow(
      all,
      [entry('1', 'a', 'break', h(9), { takenAt: 1 }), entry('2', 'b', 'break', h(9))],
      h(9, 5),
    )
    expect(r.due.map((d) => d.entry.id)).toEqual(['2'])
    expect(r.taken).toBe(1)
    expect(r.total).toBe(2)
  })

  it('only counts people who are in: not yet arrived, already gone, called out, or a lead', () => {
    const late = member('c', 'Late', { arrivedMin: h(10) })
    const gone = member('d', 'Gone', { leftMin: h(9) })
    const out = member('e', 'Out', { callOut: true })
    const lead = member('f', 'Lead', { isTl: true })
    const r = dueNow(
      [late, gone, out, lead],
      [
        entry('1', 'c', 'break', h(9)),
        entry('2', 'd', 'break', h(9)),
        entry('3', 'e', 'break', h(9)),
        entry('4', 'f', 'break', h(9)),
      ],
      h(9, 30),
    )
    expect(r.due).toEqual([])
    expect(r.soon).toEqual([])
  })

  it('says how long a meal has before it must start, and when that has passed', () => {
    const r = dueNow([ren], [entry('1', 'a', 'meal', h(11))], h(12, 15))
    // The shift started at 7:00, so a meal must start by 12:30.
    expect(r.due[0]?.mealDeadlineIn).toBe(15)
    const past = dueNow([ren], [entry('1', 'a', 'meal', h(11))], h(12, 45))
    expect(past.due[0]?.mealDeadlineIn).toBe(-15)
    expect(
      dueNow([ren], [entry('2', 'a', 'break', h(9))], h(9, 5)).due[0]?.mealDeadlineIn,
    ).toBeNull()
  })

  it('works from the hours actually worked after a late arrival', () => {
    const late = member('c', 'Late', { arrivedMin: h(8) })
    const r = dueNow([late], [entry('1', 'c', 'meal', h(11))], h(12, 15))
    // Arrived at 8:00, so the latest start is 1:30p, not 12:30p.
    expect(r.due[0]?.mealDeadlineIn).toBe(75)
  })
})

describe('lateText', () => {
  it('reads plainly', () => {
    expect(lateText(0)).toBe('due now')
    expect(lateText(12)).toBe('12 min late')
    expect(lateText(75)).toBe('1h 15 min late')
  })
})

describe('awayNow', () => {
  const ren = member('a', 'Ren')
  const sam = member('b', 'Sam')
  const at = (h: number, m: number) => new Date(2026, 11, 6, h, m).getTime()

  it('lists who started a break or meal and is not yet due back', () => {
    const r = awayNow(
      [ren, sam],
      [
        entry('1', 'a', 'break', h(9), { takenAt: at(9, 2) }),
        entry('2', 'b', 'meal', h(9), { takenAt: at(8, 50) }),
      ],
      at(9, 10),
    )
    expect(r.map((a) => [a.member.name, a.entry.kind])).toEqual([
      ['Sam', 'meal'],
      ['Ren', 'break'],
    ])
    expect(r[1]?.backBy).toBe(at(9, 17))
  })
  it('lets someone go once their time is up, and ignores what was not taken', () => {
    const r = awayNow(
      [ren, sam],
      [entry('1', 'a', 'break', h(9), { takenAt: at(9, 0) }), entry('2', 'b', 'break', h(9))],
      at(9, 15),
    )
    expect(r).toEqual([])
  })
  it('counts someone who has just gone even if the screen’s clock is a few seconds behind', () => {
    const r = awayNow(
      [ren],
      [entry('1', 'a', 'break', h(9), { takenAt: at(9, 0) + 5000 })],
      at(9, 0),
    )
    expect(r).toHaveLength(1)
  })
})
