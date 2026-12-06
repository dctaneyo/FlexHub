import { describe, expect, it } from 'vitest'
import {
  batchesFor,
  elapsedMs,
  formatElapsed,
  OVER_AFTER_MS,
  statusOf,
  summaryFor,
  WATCH_AT_MS,
} from './timer'

const min = (n: number) => n * 60_000

describe('statusOf', () => {
  it('is normal under 25 minutes, watch from 25, and over after 30', () => {
    expect(statusOf(min(24) + 59_999)).toBe('ok')
    expect(statusOf(WATCH_AT_MS)).toBe('watch')
    expect(statusOf(OVER_AFTER_MS)).toBe('watch')
    expect(statusOf(OVER_AFTER_MS + 999)).toBe('watch') // the clock still reads 30:00
    expect(statusOf(OVER_AFTER_MS + 1000)).toBe('over')
    expect(statusOf(0)).toBe('ok')
  })
})

describe('formatElapsed', () => {
  it('counts up in whole seconds and never runs ahead', () => {
    expect(formatElapsed(0)).toBe('0:00')
    expect(formatElapsed(999)).toBe('0:00')
    expect(formatElapsed(65_000)).toBe('1:05')
    expect(formatElapsed(min(27) + 30_500)).toBe('27:30')
    expect(formatElapsed(min(61) + 3_000)).toBe('1:01:03')
  })
})

describe('elapsedMs', () => {
  it('runs against the clock until stopped, then stays', () => {
    expect(elapsedMs({ startedAt: 1000, stoppedAt: null }, 6000)).toBe(5000)
    expect(elapsedMs({ startedAt: 1000, stoppedAt: 4000 }, 99_999)).toBe(3000)
  })
  it('is never negative, even if another device’s clock was ahead', () => {
    expect(elapsedMs({ startedAt: 5000, stoppedAt: null }, 1000)).toBe(0)
  })
})

describe('summaryFor and batchesFor', () => {
  it('counts finished batches and gives the latest one’s length', () => {
    const b = (id: string, startedAt: number, stoppedAt: number | null) => ({
      id,
      shiftId: 's',
      startedAt,
      stoppedAt,
    })
    expect(
      summaryFor([b('1', 0, min(20)), b('2', min(30), min(55)), b('3', min(60), null)]),
    ).toEqual({ count: 2, lastMs: min(25) })
    expect(summaryFor([])).toEqual({ count: 0, lastMs: null })
  })
  it('reads only the day’s rows', () => {
    const row = (id: string, fields: Record<string, unknown>) => ({
      table: 'batchEvents' as const,
      id,
      fields,
      clocks: {},
    })
    const out = batchesFor('d1', [
      row('a', { dayId: 'd1', dayTmId: 's1', startedAt: 10, stoppedAt: null }),
      row('b', { dayId: 'd2', dayTmId: 's1', startedAt: 10, stoppedAt: 20 }),
    ])
    expect(out).toEqual([{ id: 'a', shiftId: 's1', startedAt: 10, stoppedAt: null }])
  })
})
