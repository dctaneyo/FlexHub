import { describe, expect, it } from 'vitest'
import type { Member } from '../team/roster'
import type { EntryRow } from './model'
import { nextItems } from './NextView'

const h = (hours: number, minutes = 0) => hours * 60 + minutes
const at = (min: number) => new Date(2031, 0, 1, 0, 0).getTime() + min * 60_000
const member = (id: string, extra: Partial<Member> = {}): Member => ({
  id,
  personId: `p-${id}`,
  gridName: id,
  preferredName: '',
  employeeId: '',
  name: id,
  startMin: h(6),
  endMin: h(14, 30),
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
  shiftId: string,
  kind: 'break' | 'meal',
  startMin: number,
  extra: Partial<EntryRow> = {},
): EntryRow => ({
  id: `${shiftId}-${kind}`,
  shiftId,
  kind,
  startMin,
  lengthMin: kind === 'break' ? 15 : 30,
  locked: false,
  reason: null,
  takenAt: null,
  ...extra,
})
const now = h(9, 40)
const list = (members: Member[], entries: EntryRow[], whole = false) =>
  nextItems(members, entries, now, at(now), whole).map((i) => [
    i.member.name,
    i.entry.kind,
    i.state,
  ])

describe('the next two hours', () => {
  it('looks back half an hour and ahead two hours', () => {
    const team = [member('Ren'), member('Sam'), member('Tia'), member('Jo')]
    expect(
      list(team, [
        entry('Ren', 'break', h(9, 5)), // 35 minutes ago: off the list
        entry('Sam', 'break', h(9, 15)), // went by unmarked
        entry('Tia', 'break', h(11, 40)), // two hours ahead, just in
        entry('Jo', 'break', h(11, 45)), // past two hours: off the list
      ]),
    ).toEqual([
      ['Sam', 'break', 'lapsed'],
      ['Tia', 'break', 'coming'],
    ])
  })
  it('keeps a meal not taken until it is, however long ago, and drops it once they have gone home', () => {
    const team = [member('Ren'), member('Sam', { endMin: h(9, 30) })]
    expect(list(team, [entry('Ren', 'meal', h(8, 30)), entry('Sam', 'meal', h(8, 30))])).toEqual([
      ['Ren', 'meal', 'missed-meal'],
    ])
  })
  it('says who is done and who is out right now', () => {
    const team = [member('Ren'), member('Sam')]
    const items = nextItems(
      team,
      [
        entry('Ren', 'break', h(9, 15), { takenAt: at(h(9, 15)) }),
        entry('Sam', 'break', h(9, 30), { takenAt: at(h(9, 32)) }),
      ],
      now,
      at(now),
    )
    expect(items.map((i) => [i.member.name, i.state, i.back])).toEqual([
      ['Ren', 'done', null],
      ['Sam', 'out', h(9, 47)],
    ])
  })
  it('shows everything once the whole day is asked for', () => {
    const team = [member('Ren')]
    expect(list(team, [entry('Ren', 'break', h(7)), entry('Ren', 'meal', h(13))], true)).toEqual([
      ['Ren', 'break', 'lapsed'],
      ['Ren', 'meal', 'coming'],
    ])
  })
})
