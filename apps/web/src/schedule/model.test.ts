import type { PlannedEntry } from '@flexhub/shared'
import { describe, expect, it } from 'vitest'
import type { Member } from '../team/roster'
import {
  diffSchedule,
  type EntryRow,
  entriesFor,
  missingEntries,
  needs,
  peaks,
  spikesFor,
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
