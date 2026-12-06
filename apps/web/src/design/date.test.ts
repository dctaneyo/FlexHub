import { describe, expect, it } from 'vitest'
import {
  addDays,
  addMonths,
  compareIso,
  daysInMonth,
  formatAria,
  formatLong,
  formatMonth,
  monthGrid,
  parseIso,
  todayIso,
  weekday,
} from './date'

describe('parseIso', () => {
  it('reads valid dates', () => {
    expect(parseIso('2026-11-30')).toEqual({ y: 2026, m: 11, d: 30 })
  })

  it('rejects malformed or impossible dates', () => {
    expect(parseIso('2026-13-01')).toBeNull()
    expect(parseIso('2026-02-30')).toBeNull()
    expect(parseIso('11/30/2026')).toBeNull()
    expect(parseIso('')).toBeNull()
  })
})

describe('calendar math', () => {
  it('knows month lengths including leap years', () => {
    expect(daysInMonth(2026, 2)).toBe(28)
    expect(daysInMonth(2028, 2)).toBe(29)
    expect(daysInMonth(2026, 11)).toBe(30)
    expect(daysInMonth(2026, 12)).toBe(31)
  })

  it('finds the weekday (0 is Sunday)', () => {
    expect(weekday(2026, 11, 30)).toBe(1) // Monday
    expect(weekday(2026, 12, 6)).toBe(0) // Sunday
  })

  it('adds days across months and years', () => {
    expect(addDays('2026-11-30', 1)).toBe('2026-12-01')
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28')
    expect(addDays('2026-11-30', 7)).toBe('2026-12-07')
  })

  it('adds months and keeps the day inside the new month', () => {
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28')
    expect(addMonths('2026-11-30', 1)).toBe('2026-12-30')
    expect(addMonths('2026-12-15', 1)).toBe('2027-01-15')
    expect(addMonths('2026-01-15', -1)).toBe('2025-12-15')
  })

  it('compares dates as text', () => {
    expect(compareIso('2026-11-30', '2026-12-01')).toBeLessThan(0)
    expect(compareIso('2026-12-01', '2026-11-30')).toBeGreaterThan(0)
    expect(compareIso('2026-11-30', '2026-11-30')).toBe(0)
  })
})

describe('formatting', () => {
  it('formats a date for people', () => {
    expect(formatLong('2026-11-30')).toBe('Mon, Nov 30')
    expect(formatLong('2026-12-06')).toBe('Sun, Dec 6')
  })

  it('spells a date out for screen readers', () => {
    expect(formatAria('2026-11-30')).toBe('Monday, November 30')
    expect(formatAria('2026-12-01')).toBe('Tuesday, December 1')
  })

  it('formats a month title', () => {
    expect(formatMonth(2026, 11)).toBe('November 2026')
  })

  it('uses the device local date for today', () => {
    expect(todayIso(new Date(2026, 10, 30, 23, 59))).toBe('2026-11-30')
    expect(todayIso(new Date(2027, 0, 1, 0, 0))).toBe('2027-01-01')
  })
})

describe('monthGrid', () => {
  it('always returns six weeks of seven days starting on Sunday', () => {
    const grid = monthGrid(2026, 11)
    expect(grid).toHaveLength(6)
    for (const week of grid) expect(week).toHaveLength(7)
  })

  it('starts on the 1st when the month begins on a Sunday', () => {
    const grid = monthGrid(2026, 11)
    expect(grid[0]?.[0]).toEqual({ iso: '2026-11-01', inMonth: true })
  })

  it('pads with the previous and next month', () => {
    const grid = monthGrid(2026, 12) // Dec 1 2026 is a Tuesday
    expect(grid[0]?.[0]).toEqual({ iso: '2026-11-29', inMonth: false })
    expect(grid[0]?.[2]).toEqual({ iso: '2026-12-01', inMonth: true })
    const last = grid[5]?.[6]
    expect(last?.inMonth).toBe(false)
  })

  it('contains every day of the month exactly once', () => {
    const days = monthGrid(2026, 2)
      .flat()
      .filter((c) => c.inMonth)
    expect(days).toHaveLength(28)
    expect(new Set(days.map((c) => c.iso)).size).toBe(28)
  })
})
