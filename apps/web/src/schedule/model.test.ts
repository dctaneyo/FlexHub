import type { PlannedEntry } from '@flexhub/shared'
import { describe, expect, it } from 'vitest'
import type { Member } from '../team/roster'
import {
  diffSchedule,
  type EntryRow,
  entriesFor,
  fixedForRebuild,
  missingEntries,
  needs,
  peaks,
  spikesFor,
  staleEntries,
} from './model'

const member = (
  id: string,
  startMin: number,
  endMin: number,
  extra: Partial<Member> = {},
): Member => ({
  id,
  personId: `p-${id}`,
  gridName: id,
  preferredName: '',
  employeeId: '',
  name: id,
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
const plan = (
  shiftId: string,
  kind: 'break' | 'meal',
  startMin: number,
  reason: string | null = null,
): PlannedEntry => ({
  shiftId,
  kind,
  startMin,
  lengthMin: kind === 'break' ? 15 : 30,
  locked: false,
  reason,
})

describe('needs', () => {
  it('says what each team member gets', () => {
    expect(needs(member('a', 420, 930))).toEqual({ reason: null, break: true, meal: true })
    expect(needs(member('a', 420, 720))).toEqual({ reason: null, break: true, meal: false })
    expect(needs(member('a', 420, 600)).reason).toBe('under-4-hours')
    expect(needs(member('a', 420, 930, { isTl: true })).reason).toBe('team-lead')
  })
})

describe('diffSchedule', () => {
  const scheduled = new Set(['a', 'b'])
  it('writes nothing when the plan matches what is there', () => {
    const d = diffSchedule([entry('1', 'a', 'break', 540)], [plan('a', 'break', 540)], scheduled)
    expect(d).toEqual({ create: [], update: [], remove: [] })
  })
  it('moves, creates and removes only what changed', () => {
    const d = diffSchedule(
      [entry('1', 'a', 'break', 540), entry('2', 'a', 'meal', 660), entry('3', 'b', 'break', 570)],
      [plan('a', 'break', 555, 'Moved'), plan('b', 'break', 570), plan('b', 'meal', 700)],
      scheduled,
    )
    expect(d.update).toEqual([{ id: '1', startMin: 555, reason: 'Moved' }])
    expect(d.create).toEqual([plan('b', 'meal', 700)])
    expect(d.remove).toEqual(['2'])
  })
  it('never changes a locked entry', () => {
    const d = diffSchedule(
      [entry('1', 'a', 'break', 540, { locked: true })],
      [plan('a', 'break', 600)],
      scheduled,
    )
    expect(d).toEqual({ create: [], update: [], remove: [] })
  })
  it('removes entries of people who left the day or no longer need one, even locked ones', () => {
    const d = diffSchedule(
      [
        entry('1', 'gone', 'break', 540, { locked: true }),
        entry('2', 'a', 'break', 540),
        entry('3', 'a', 'break', 555),
      ],
      [plan('a', 'break', 540)],
      scheduled,
    )
    expect(d.remove.sort()).toEqual(['1', '3'])
  })
})

describe('missingEntries and peaks', () => {
  it('counts people who still need a break or meal', () => {
    const members = [
      member('a', 420, 930),
      member('b', 420, 930),
      member('tl', 420, 930, { isTl: true }),
    ]
    expect(
      missingEntries(members, [entry('1', 'a', 'break', 540), entry('2', 'a', 'meal', 660)]),
    ).toBe(1)
    expect(missingEntries(members, [])).toBe(2)
  })
  it('finds the most people away at once', () => {
    expect(
      peaks([
        entry('1', 'a', 'break', 540),
        entry('2', 'b', 'break', 540),
        entry('3', 'c', 'meal', 540),
      ]),
    ).toEqual({ breaks: 2, meals: 1 })
    expect(peaks([])).toEqual({ breaks: 0, meals: 0 })
  })
})

describe('reading rows', () => {
  it('keeps only the day’s entries and spikes, spikes by time', () => {
    const row = (id: string, fields: Record<string, unknown>) => ({
      table: 'spikes' as const,
      id,
      fields,
      clocks: {},
    })
    expect(
      spikesFor('d1', [
        row('s2', { dayId: 'd1', startMin: 700, delta: 3 }),
        row('s1', { dayId: 'd1', startMin: 600, delta: 15 }),
        row('x', { dayId: 'd2', startMin: 1, delta: 1 }),
      ]).map((s) => s.id),
    ).toEqual(['s1', 's2'])
    expect(entriesFor(null, [])).toEqual([])
  })
})

describe('fixedForRebuild', () => {
  const day = '2026-12-06'
  const at = (h: number, m = 0) => new Date(2026, 11, 6, h, m).getTime()
  const entries = [
    entry('past', 'a', 'break', 540),
    entry('ahead', 'a', 'meal', 660),
    entry('taken', 'b', 'break', 540, { takenAt: at(9, 22) }),
    entry('kept', 'b', 'meal', 700, { locked: true }),
  ]
  const lockedIds = (f: ReturnType<typeof fixedForRebuild>) =>
    f.entries.filter((e) => e.locked).map((e) => e.id)

  it('plans the whole day when nothing is planned yet', () => {
    expect(fixedForRebuild([], day, at(10))).toEqual({ entries: [], notBefore: undefined })
  })
  it('leaves what has happened alone, and places anything new from the next quarter hour', () => {
    const f = fixedForRebuild(entries, day, at(10, 5))
    expect(lockedIds(f).sort()).toEqual(['kept', 'past', 'taken'])
    expect(f.notBefore).toBe(615)
  })
  it('counts a taken break where it really happened, to the nearest quarter hour', () => {
    const f = fixedForRebuild(entries, day, at(10, 5))
    expect(f.entries.find((e) => e.id === 'taken')?.startMin).toBe(555)
    expect(f.entries.find((e) => e.id === 'past')?.startMin).toBe(540)
  })
  it('keeps what you set by hand and what was taken, on any day, but only holds the past for today', () => {
    const other = fixedForRebuild(entries, '2026-12-07', at(10))
    expect(lockedIds(other).sort()).toEqual(['kept', 'taken'])
    expect(other.notBefore).toBeUndefined()
  })
  it('does not treat a taken time from another day as where it happened', () => {
    const f = fixedForRebuild(
      [entry('t', 'a', 'break', 540, { takenAt: new Date(2026, 11, 1, 9).getTime() })],
      day,
      at(10),
    )
    expect(f.entries[0]?.startMin).toBe(540)
    expect(f.entries[0]?.locked).toBe(true)
  })
})

describe('diffSchedule and taken entries', () => {
  it('never removes a taken break, even when its person no longer needs one', () => {
    const d = diffSchedule(
      [entry('1', 'gone', 'break', 540, { takenAt: 5, locked: true })],
      [],
      new Set(),
    )
    expect(d.remove).toEqual([])
  })
})

describe('diffSchedule and a break or meal that is there twice', () => {
  const planned = [
    { shiftId: 'a', kind: 'meal', startMin: 660, lengthMin: 30, locked: false, reason: null },
  ] as PlannedEntry[]
  const both = (x: Partial<EntryRow>, y: Partial<EntryRow>) => [
    entry('1', 'a', 'meal', 600, x),
    entry('2', 'a', 'meal', 690, y),
  ]
  it('keeps the earliest and removes the other, whatever order they arrive in', () => {
    expect(diffSchedule(both({}, {}), planned, new Set(['a'])).remove).toEqual(['2'])
    expect(diffSchedule(both({}, {}).reverse(), planned, new Set(['a'])).remove).toEqual(['2'])
  })
  it('keeps the one that was set by hand over an earlier one that was not', () => {
    expect(diffSchedule(both({}, { locked: true }), planned, new Set(['a'])).remove).toEqual(['1'])
  })
  it('keeps the one that was taken, and never removes a taken one', () => {
    expect(diffSchedule(both({}, { takenAt: 5 }), planned, new Set(['a'])).remove).toEqual(['1'])
    expect(
      diffSchedule(both({ takenAt: 4 }, { takenAt: 5 }), planned, new Set(['a'])).remove,
    ).toEqual([])
  })
})
describe('staleEntries', () => {
  const ren = member('a', 420, 930)
  it('finds entries that no longer fit after a late arrival or an early leave', () => {
    const late = { ...ren, arrivedMin: 600 } // arrived 10:00 instead of 7:00
    const early = { ...ren, id: 'b', leftMin: 600 } // leaves at 10:00
    const list = [
      entry('1', 'a', 'break', 540),
      entry('2', 'b', 'break', 540),
      entry('3', 'b', 'meal', 660),
    ]
    expect(
      staleEntries([late, early], list)
        .map((e) => e.id)
        .sort(),
    ).toEqual(['1', '2', '3'])
  })
  it('leaves alone entries that still fit, were set by hand, or were taken', () => {
    const list = [
      entry('1', 'a', 'break', 540),
      entry('2', 'a', 'meal', 100, { locked: true }),
      entry('3', 'a', 'break', 100, { takenAt: 1 }),
    ]
    expect(staleEntries([ren], list)).toEqual([])
  })
})
