import { describe, expect, it } from 'vitest'
import type { Note } from '../notes/model'
import type { StoredRow } from '../sync/db'
import { profileFor } from './profile'

type Table = StoredRow['table']
const row = (table: Table, id: string, fields: Record<string, unknown>): StoredRow => ({
  table,
  id,
  fields,
  clocks: {},
})
const min = (n: number) => n * 60_000

const people = [
  row('people', 'p1', { gridName: 'Alva, Ren', preferredName: 'Rennie', employeeId: '1234' }),
  row('people', 'p2', { gridName: 'Bock, Sam', employeeId: '5678' }),
]
const days = [row('days', 'd1', { date: '2026-12-01' }), row('days', 'd2', { date: '2026-12-02' })]
const dayTms = [
  row('dayTms', 's1', { dayId: 'd1', personId: 'p1', startMin: 360, endMin: 870, sfs: true }),
  row('dayTms', 's2', {
    dayId: 'd2',
    personId: 'p1',
    startMin: 420,
    endMin: 930,
    arrivedMin: 450,
    training: true,
  }),
  row('dayTms', 's3', { dayId: 'd1', personId: 'p2', startMin: 360, endMin: 870 }),
]
const batch = (id: string, dayTmId: string, startedAt: number, stoppedAt: number | null) =>
  row('batchEvents', id, { dayTmId, dayId: 'd', startedAt, stoppedAt })
const note = (id: string, personId: string | null, createdAt: number): Note => ({
  people: personId ? [personId] : [],
  depth: 0,
  position: createdAt,
  id,
  dayId: 'd1',
  date: '2026-12-01',
  body: id,
  kind: null,
  pinned: false,
  isTask: false,
  doneAt: null,
  createdAt,
})
const base = { people, dayTms, days }

describe('profileFor', () => {
  it('is null for someone who is not on record', () => {
    expect(profileFor({ ...base, personId: 'nobody', batchRows: [], notes: [] })).toBeNull()
  })

  it('lists their shifts, newest first, with how each day went', () => {
    const p = profileFor({ ...base, personId: 'p1', batchRows: [], notes: [] })
    expect(p?.person).toEqual({
      id: 'p1',
      gridName: 'Alva, Ren',
      preferredName: 'Rennie',
      employeeId: '1234',
    })
    expect(p?.shifts.map((s) => [s.date, s.sfs, s.training, s.arrivedMin])).toEqual([
      ['2026-12-02', false, true, 450],
      ['2026-12-01', true, false, null],
    ])
  })

  it('collects only the notes written about them, newest first', () => {
    const p = profileFor({
      ...base,
      personId: 'p1',
      batchRows: [],
      notes: [note('a', 'p1', 1), note('b', 'p2', 2), note('c', 'p1', 3), note('d', null, 4)],
    })
    expect(p?.notes.map((n) => n.id)).toEqual(['c', 'a'])
  })

  it('works out their batches across days, leaving out other people’s and unfinished ones', () => {
    const p = profileFor({
      ...base,
      personId: 'p1',
      notes: [],
      batchRows: [
        batch('b1', 's1', 0, min(20)),
        batch('b2', 's1', min(60), min(95)), // 35 minutes, over
        batch('b3', 's2', 10_000_000, 10_000_000 + min(30)),
        batch('b4', 's2', 20_000_000, null), // still running
        batch('b5', 's3', 0, min(99)), // someone else's
      ],
    })
    expect(p?.batches).toMatchObject({ count: 3, over: 1 })
    expect(p?.batches.averageMs).toBeCloseTo(min(85) / 3)
    expect(p?.batches.fastestMs).toBe(min(20))
    expect(p?.batches.slowestMs).toBe(min(35))
    expect(p?.batches.days.map((d) => [d.date, d.count, d.over])).toEqual([
      ['2026-12-02', 1, 0],
      ['2026-12-01', 2, 1],
    ])
    expect(p?.batches.recent[0]?.id).toBe('b3')
  })

  it('has empty batch numbers before any batch', () => {
    const p = profileFor({ ...base, personId: 'p2', batchRows: [], notes: [] })
    expect(p?.batches).toMatchObject({
      count: 0,
      averageMs: null,
      fastestMs: null,
      slowestMs: null,
      over: 0,
      days: [],
    })
  })

  it('judges long batches by the limits given', () => {
    const p = profileFor({
      ...base,
      personId: 'p1',
      notes: [],
      batchRows: [batch('b1', 's1', 0, min(22))],
      limits: { watchMs: min(10), overMs: min(20), overMin: 20 },
    })
    expect(p?.batches.over).toBe(1)
  })

  it('shows only the most recent batches in the list', () => {
    const many = Array.from({ length: 15 }, (_, i) =>
      batch(`b${i}`, 's1', i * 1000, i * 1000 + 500),
    )
    const p = profileFor({ ...base, personId: 'p1', notes: [], batchRows: many, recentCount: 5 })
    expect(p?.batches.recent).toHaveLength(5)
    expect(p?.batches.count).toBe(15)
  })
})
