import { DEFAULT_RULES } from '@flexhub/shared'
import { describe, expect, it } from 'vitest'
import type { EntryRow } from '../schedule/model'
import type { Member } from '../team/roster'
import { floorInfo } from './floor'
import { spanOf } from './ShiftStrip'
import { closeSlots, tileView } from './tileView'

const h = (hours: number, minutes = 0) => hours * 60 + minutes
const member = (extra: Partial<Member> = {}): Member => ({
  id: 'a',
  personId: 'p',
  gridName: 'Ren',
  preferredName: '',
  employeeId: '',
  name: 'Ren',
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
const view = (m: Member, e: EntryRow[], now: number | null, built = true) => {
  const ms = now === null ? 0 : new Date(2031, 0, 1, 0, 0).getTime() + now * 60_000
  const info = floorInfo(m, e, now, ms, DEFAULT_RULES)
  return tileView(m, info, now, DEFAULT_RULES, built)
}
const both = [entry('b', 'break', h(8, 30)), entry('m', 'meal', h(11))]
describe('tileView', () => {
  it('says where someone from another work center is from, instead of two empty pills', () => {
    const v = view(member({ workCenter: 'Specialty › Tech' }), both, h(8))
    expect(v.slots).toEqual([])
    expect(v.note).toBe('Tech')
    expect(v.range).toBe('6a–2:30p')
  })
  it('shows the shift short, and a pill each for break and meal', () => {
    const v = view(member(), both, h(7))
    expect(v.range).toBe('6a–2:30p')
    expect(v.slots).toEqual([
      { kind: 'break', state: 'coming', time: '8:30a' },
      { kind: 'meal', state: 'coming', time: '11:00a' },
    ])
  })
  it('marks a break within half an hour or due as soon, and a long past one as lapsed', () => {
    expect(view(member(), both, h(8)).slots[0]?.state).toBe('soon')
    expect(view(member(), both, h(8, 45)).slots[0]?.state).toBe('soon')
    // Not worded and not alarming: a break is theirs to take, and it is paid.
    expect(view(member(), both, h(9, 31)).slots[0]?.state).toBe('lapsed')
  })
  it('marks a meal close, including the latest it may start, as soon', () => {
    expect(view(member(), both, h(10, 30)).slots[1]?.state).toBe('soon')
    expect(view(member(), [entry('m', 'meal', h(13))], h(11, 40)).slots[1]?.state).toBe('soon')
  })
  it('marks a meal at 5.75 hours as at risk, naming the 6 hour mark, whether or not one is planned', () => {
    const v = view(member(), both, h(11, 50))
    expect(v.slots[1]).toEqual({ kind: 'meal', state: 'risk', time: 'by 12:00p' })
    expect(view(member(), [both[0] as EntryRow], h(11, 50)).slots[1]).toEqual({
      kind: 'meal',
      state: 'risk',
      time: 'by 12:00p',
    })
    // A meal that was taken is just done.
    const ate = entry('m', 'meal', h(11), { takenAt: new Date(2031, 0, 1, 11, 5).getTime() })
    expect(view(member(), [both[0] as EntryRow, ate], h(11, 50)).slots[1]?.state).toBe('taken')
  })
  it('shows what has happened: taken at the real time, and a skipped break as the same thing', () => {
    const taken = entry('b', 'break', h(8, 30), { takenAt: new Date(2031, 0, 1, 8, 40).getTime() })
    const skipped = entry('b', 'break', h(8, 30), { skippedAt: 1 })
    expect(view(member(), [taken, both[1] as EntryRow], h(9)).slots[0]?.state).toBe('taken')
    // A paid break taken and one skipped come to the same, so both are simply done.
    expect(view(member(), [skipped, both[1] as EntryRow], h(9)).slots[0]?.state).toBe('taken')
  })
  it('offers to add one that is needed and not planned, once there is a schedule', () => {
    const v = view(member(), [entry('b', 'break', h(8, 30))], h(7))
    expect(v.slots[1]).toEqual({ kind: 'meal', state: 'add', time: '' })
    // With no schedule yet, nothing is offered: both pills just show dashes.
    expect(view(member(), [], h(7), false).slots).toEqual([
      { kind: 'break', state: 'none', time: '---' },
      { kind: 'meal', state: 'none', time: '---' },
    ])
  })
  it('keeps the meal pill on a short shift, with dashes for its time', () => {
    const short = member({ startMin: h(9), endMin: h(13) })
    const v = view(short, [{ ...entry('b', 'break', h(10, 45)) }], h(9, 30))
    expect(v.slots).toEqual([
      { kind: 'break', state: 'coming', time: '10:45a' },
      { kind: 'meal', state: 'none', time: '---' },
    ])
  })
  it('shows dashes for both when there is nothing to plan for them', () => {
    const v = view(member({ startMin: h(11), endMin: h(14) }), [], h(11, 30))
    expect(v.slots.map((x) => [x.kind, x.state, x.time])).toEqual([
      ['break', 'none', '---'],
      ['meal', 'none', '---'],
    ])
  })
  it('replaces the lines with a note once the shift is over or cut short', () => {
    expect(view(member({ leftMin: h(13, 15) }), both, h(13, 30)).note).toBe('Early out 1:15p')
    expect(view(member(), both, h(14, 45)).note).toBe('Ended 2:30p')
  })
  it('says when they are due back from a break or meal', () => {
    const out = entry('b', 'break', h(8, 30), { takenAt: new Date(2031, 0, 1, 8, 30).getTime() })
    const m = member()
    const now = h(8, 40)
    const info = floorInfo(
      m,
      [out, both[1] as EntryRow],
      now,
      new Date(2031, 0, 1, 8, 40).getTime(),
      DEFAULT_RULES,
    )
    expect(tileView(m, info, now, DEFAULT_RULES, true).out).toEqual({
      kind: 'break',
      time: '8:45a',
    })
  })
  it('keeps only what is close while a timer runs', () => {
    const v = view(member(), both, h(8, 20))
    expect(closeSlots(v.slots).map((s) => s.kind)).toEqual(['break'])
    expect(closeSlots(view(member(), both, h(7)).slots)).toEqual([])
    // A meal at risk is always close.
    expect(closeSlots(view(member(), both, h(11, 50)).slots).map((x) => x.state)).toContain('risk')
  })
})
describe('what a tile says next', () => {
  it('names only the next thing, with how long until it once it is within the hour', () => {
    expect(view(member(), both, h(7)).next).toEqual({ text: 'Break 8:30a', sub: '', tone: null })
    expect(view(member(), both, h(8, 25)).next).toEqual({
      text: 'Break 8:30a',
      sub: 'in 5 min',
      tone: 'soon',
    })
    expect(view(member(), both, h(8, 40)).next.sub).toBe('10 min late')
  })
  it('moves on to the meal once the break is done, and says the break is done', () => {
    const taken = new Date(2031, 0, 1, 8, 30).getTime()
    const v = view(
      member(),
      [entry('b', 'break', h(8, 30), { takenAt: taken }), both[1] as EntryRow],
      h(9),
    )
    expect(v.next).toEqual({ text: 'Meal 11:00a', sub: 'Break done', tone: null })
  })
  it('puts a meal at risk first, in its own words', () => {
    const v = view(member(), both, h(11, 50))
    expect(v.next).toEqual({ text: 'Meal by 12:00p', sub: 'Meal compliance', tone: 'risk' })
  })
  it('only strikes through a break that went by, never words it', () => {
    const late = [entry('b', 'break', h(8, 30)), entry('m', 'meal', h(12))]
    const v = view(member({ endMin: h(16) }), late, h(9, 45))
    expect(v.next).toEqual({ text: 'Meal 12:00p', sub: 'Break 8:30a', struck: true, tone: null })
  })
  it('says when they are back while out', () => {
    const out = new Date(2031, 0, 1, 8, 30).getTime()
    const v = view(
      member(),
      [entry('b', 'break', h(8, 30), { takenAt: out }), both[1] as EntryRow],
      h(8, 35),
    )
    expect(v.next).toEqual({ text: 'Back 8:45a', sub: 'On break', tone: 'out' })
    expect(v.marks[0]).toEqual({ kind: 'break', state: 'out', startMin: h(8, 30), lengthMin: 15 })
  })
  it('puts the shift and every break and meal on the strip', () => {
    const v = view(member(), both, h(7))
    expect([v.startMin, v.endMin]).toEqual([h(6), h(14, 30)])
    expect(v.marks.map((m) => [m.kind, m.state, m.startMin])).toEqual([
      ['break', 'coming', h(8, 30)],
      ['meal', 'coming', h(11)],
    ])
  })
})
describe('spanOf', () => {
  it('covers the earliest start to the latest end, so strips line up', () => {
    expect(
      spanOf([
        { startMin: h(6), endMin: h(14) },
        { startMin: h(5), endMin: h(13) },
      ]),
    ).toEqual({ lo: h(5), hi: h(14) })
    expect(spanOf([])).toBeNull()
  })
})
