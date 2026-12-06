import { describe, expect, it } from 'vitest'
import { normalizeGrid, paidHours, parseGridTime, type RawGrid, type RawRow } from './grid'

const row = (extra: Partial<RawRow> = {}): RawRow => ({
  group: 'FULFILLMENT',
  name: 'Doe, Jane',
  employeeId: '1234',
  badges: [],
  start: '6a',
  end: '2p',
  hours: 7.5,
  ...extra,
})
const grid = (rows: RawRow[], extra: Partial<RawGrid> = {}): RawGrid => ({
  gridDate: null,
  headerCounts: [],
  rows,
  ...extra,
})

describe('parseGridTime', () => {
  it('reads the grid’s time style', () => {
    expect(parseGridTime('6a')).toBe(360)
    expect(parseGridTime('1015a')).toBe(615)
    expect(parseGridTime('12p')).toBe(720)
    expect(parseGridTime('12a')).toBe(0)
    expect(parseGridTime('1130p')).toBe(23 * 60 + 30)
    expect(parseGridTime(' 530P ')).toBe(17 * 60 + 30)
  })
  it('refuses anything else', () => {
    for (const bad of ['', '6', '13a', '0a', '6:30a', '675a', 'noon'])
      expect(parseGridTime(bad)).toBeNull()
  })
})

describe('paidHours', () => {
  it('takes off the meal only on shifts of 6 hours or more', () => {
    expect(paidHours(360, 840)).toBe(7.5)
    expect(paidHours(360, 720)).toBe(5.5)
    expect(paidHours(9 * 60 + 15, 14 * 60 + 45)).toBe(5.5)
    expect(paidHours(900, 900 + 390)).toBe(6)
  })
})

describe('normalizeGrid', () => {
  it('turns a good row into minutes with no warnings', () => {
    const { rows } = normalizeGrid([grid([row({ badges: ['SE'] })])])
    expect(rows).toEqual([
      {
        group: 'FULFILLMENT',
        gridName: 'Doe, Jane',
        employeeId: '1234',
        badges: ['SE'],
        isTl: false,
        startMin: 360,
        endMin: 840,
        warnings: [],
      },
    ])
  })

  it('carries shifts past midnight and marks team leads', () => {
    const { rows } = normalizeGrid([
      grid([
        row({ start: '2p', end: '12a', hours: 9.5, badges: ['TL'] }),
        row({ employeeId: '2222', start: '10p', end: '6a', hours: 7.5 }),
      ]),
    ])
    expect(rows.map((r) => [r.startMin, r.endMin, r.warnings])).toEqual([
      [840, 1440, []],
      [1320, 1800, []],
    ])
    expect(rows[0]?.isTl).toBe(true)
  })

  it('flags a misread time through the printed hours', () => {
    const [bad] = normalizeGrid([grid([row({ end: '3p' })])]).rows
    expect(bad?.warnings[0]).toMatch(/8\.50 paid hours but the grid shows 7\.50/)
  })

  it('flags a bad ID, an odd time and unreadable text', () => {
    const { rows } = normalizeGrid([
      grid([
        row({ employeeId: '12' }),
        row({ employeeId: '3333', start: '607a', end: '2p', hours: 7.5 }),
        row({ employeeId: '4444', start: 'xx' }),
      ]),
    ])
    expect(rows[0]?.warnings.join()).toMatch(/not 4 digits/)
    expect(rows[1]?.warnings.join()).toMatch(/quarter hour/)
    expect(rows[2]?.warnings.join()).toMatch(/Could not read the start/)
  })

  it('joins overlapping photos into one row and keeps the copy that checks out', () => {
    const { rows } = normalizeGrid([
      grid([row(), row({ employeeId: '5555', hours: 9 })]),
      grid([row(), row({ employeeId: '5555', hours: 7.5 })]),
    ])
    expect(rows).toHaveLength(2)
    expect(rows.find((r) => r.employeeId === '5555')?.warnings).toEqual([])
  })

  it('keeps one person who is in two groups at the same time as two rows', () => {
    const { rows } = normalizeGrid([grid([row(), row({ group: 'PRESENTATION' })])])
    expect(rows).toHaveLength(2)
  })

  it('notes when the row count disagrees with the header, or the dates differ', () => {
    const { notes } = normalizeGrid([
      grid([row()], { gridDate: '2026-11-30', headerCounts: [{ group: 'Fulfillment', count: 2 }] }),
      grid([], { gridDate: '2026-12-01' }),
    ])
    expect(notes.join(' ')).toMatch(/Fulfillment has 2 team members but 1 were read/)
    expect(notes.join(' ')).toMatch(/different dates/)
  })
})
