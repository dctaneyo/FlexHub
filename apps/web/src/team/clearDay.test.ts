// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import type { StoredRow } from '../sync/db'
import { type DayRows, describeClear, isEmpty, planClear } from './clearDay'

const row = (table: StoredRow['table'], id: string, fields: Record<string, unknown>) =>
  ({ table, id, fields }) as unknown as StoredRow
const empty: DayRows = {
  days: [],
  dayTms: [],
  scheduleEntries: [],
  spikes: [],
  batchEvents: [],
  notes: [],
}
describe('planClear', () => {
  const rows: DayRows = {
    days: [row('days', 'D1', { forecastOpu: '1200', forecastSfs: null })],
    dayTms: [
      row('dayTms', 's1', { dayId: 'D1', personId: 'ann' }),
      row('dayTms', 's2', { dayId: 'D1', personId: 'bo' }),
      row('dayTms', 's3', { dayId: 'D2', personId: 'ann' }),
    ],
    scheduleEntries: [
      row('scheduleEntries', 'e1', { dayId: 'D1' }),
      row('scheduleEntries', 'e2', { dayId: 'D2' }),
    ],
    spikes: [row('spikes', 'p1', { dayId: 'D1' })],
    batchEvents: [
      row('batchEvents', 'b1', { dayId: 'D1' }),
      row('batchEvents', 'b2', { dayId: 'D2' }),
    ],
    notes: [
      row('notes', 'n1', { dayId: 'D1' }),
      row('notes', 'n2', { dayId: 'D2', personId: 'cy' }),
    ],
  }
  it('takes only what belongs to the day', () => {
    const c = planClear('D1', rows)
    expect(c.shifts).toEqual(['s1', 's2'])
    expect(c.entries).toEqual(['e1'])
    expect(c.spikes).toEqual(['p1'])
    expect(c.batches).toEqual(['b1'])
    expect(c.notes).toEqual(['n1'])
    expect(c.forecast).toEqual({ opu: '1200', sfs: null })
  })
  it('offers to remove only people who appear nowhere else', () => {
    // Ann works another day, so only Bo is a leftover.
    expect(planClear('D1', rows).people).toEqual(['bo'])
  })
  it('keeps a person who has a note on another day', () => {
    const withNote = { ...rows, notes: [row('notes', 'n3', { dayId: 'D2', personId: 'bo' })] }
    expect(planClear('D1', withNote).people).toEqual([])
  })
  it('knows an empty day', () => {
    expect(isEmpty(planClear('D9', rows))).toBe(true)
    expect(isEmpty(planClear('D1', empty))).toBe(true)
    expect(isEmpty(planClear('D1', rows))).toBe(false)
  })
  it('says what will go in words, leaving out what is not there', () => {
    expect(describeClear(planClear('D1', rows))).toBe(
      '2 team members, 1 break or meal, 1 batch timer, 1 spike, 1 note and the forecast',
    )
    expect(describeClear(planClear('D1', empty))).toBe('Nothing is on this day.')
  })
})
