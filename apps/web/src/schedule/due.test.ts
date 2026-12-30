import { describe, expect, it } from 'vitest'
import type { Member } from '../team/roster'
import { awayNow } from './due'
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
