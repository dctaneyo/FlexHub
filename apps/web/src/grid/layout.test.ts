import { describe, expect, it } from 'vitest'
import { LETTER_PORTRAIT, layoutGrid, type Measure } from './layout'
import type { GridEntry, GridSection } from './model'

// Helvetica is about this wide per character, bold a little wider.
const measure: Measure = { width: (text, bold) => text.length * (bold ? 0.58 : 0.52) }
const entry = (i: number, extra: Partial<GridEntry> = {}): GridEntry => ({
  id: `e${i}`,
  name: `Lastna, Firstnam${i % 10}`.slice(0, 13),
  badges: i % 7 === 0 ? ['m', 'SE'] : i % 5 === 0 ? ['TL'] : [],
  trained: i % 9 === 0,
  callOut: false,
  startMin: 360 + (i % 12) * 60,
  endMin: 870 + (i % 12) * 60,
  ...extra,
})
const sections = (counts: Record<string, number | Record<string, number>>): GridSection[] => {
  let i = 0
  return Object.entries(counts).map(([center, spec]) => {
    const subs = typeof spec === 'number' ? { '': spec } : spec
    const groups = Object.entries(subs).map(([sub, n]) => ({
      key: sub ? `${center} › ${sub}` : center,
      sub: sub || null,
      entries: Array.from({ length: n }, () => entry(i++)),
    }))
    return { center, count: groups.reduce((s, g) => s + g.entries.length, 0), groups }
  })
}
// The store's real day, by work center.
const STORE = {
  Fulfillment: 56,
  AP: 2,
  Market: 23,
  'Food Service': { Starbucks: 10, 'Target Cafe': 9 },
  'General Merchandise': { '': 28, Presentation: 6, Receiving: 1 },
  Inbound: 34,
  'Property Management': 1,
  'Service and Engagement': {
    'Checkout Advocate': 31,
    'Front of Store Attendant': 6,
    'Order Pickup': 26,
    'Service Advocate': 7,
    'Team Leaders': 4,
  },
  Specialty: { Style: 15, Beauty: 3, 'Beauty Studio': 5, Tech: 3, 'Visual Merchandiser': 2 },
  Closing: 6,
  HR: 4,
}

describe('layoutGrid', () => {
  const layout = layoutGrid(sections(STORE), measure)
  it('puts every person on the page once', () => {
    const ids = layout.ops.flatMap((o) => (o.kind === 'entry' ? [o.entry.id] : []))
    expect(ids).toHaveLength(282)
    expect(new Set(ids).size).toBe(282)
  })
  it('keeps everything inside its column and on the page', () => {
    for (const op of layout.ops) {
      expect(op.col).toBeGreaterThanOrEqual(0)
      expect(op.col).toBeLessThan(layout.columns)
      expect(op.y).toBeGreaterThanOrEqual(0)
      const h = op.kind === 'entry' ? layout.row : op.kind === 'center' ? 15 : 10.5
      expect(op.y + h).toBeLessThanOrEqual(layout.bodyHeight + 0.01)
    }
    const right =
      LETTER_PORTRAIT.margin +
      layout.columns * layout.colWidth +
      (layout.columns - 1) * LETTER_PORTRAIT.gap
    expect(right).toBeLessThanOrEqual(LETTER_PORTRAIT.width - LETTER_PORTRAIT.margin + 0.01)
  })
  it('uses type that can be read, and fills the page’s height with rows', () => {
    expect(layout.font).toBeGreaterThan(5.5)
    expect(layout.font).toBeLessThanOrEqual(9.5)
    expect(layout.row).toBeGreaterThanOrEqual(layout.font)
  })
  it('says which center a column continues, when a center runs over', () => {
    const conts = layout.ops.filter((o) => o.kind === 'center' && o.cont)
    const starts = layout.ops.filter((o) => o.kind === 'center' && !o.cont)
    expect(starts).toHaveLength(Object.keys(STORE).length)
    // Every continuation has its center started earlier.
    for (const c of conts)
      expect(
        starts.some((s) => s.kind === 'center' && c.kind === 'center' && s.name === c.name),
      ).toBe(true)
  })
  it('never leaves a heading alone at the bottom of a column', () => {
    for (const [i, op] of layout.ops.entries()) {
      if (op.kind === 'entry') continue
      const after = layout.ops[i + 1]
      if (after) expect(after.col, `${op.kind} ${op.name}`).toBe(op.col)
    }
  })
})

describe('as the day changes', () => {
  it('gets smaller type as more people are on the page, and bigger as fewer are', () => {
    const fonts = [60, 150, 282, 330, 400].map(
      (n) => layoutGrid(sections({ Fulfillment: n }), measure).font,
    )
    for (let i = 1; i < fonts.length; i++)
      expect(fonts[i] ?? 0, `${i}`).toBeLessThanOrEqual(fonts[i - 1] ?? 0)
    expect(fonts[0]).toBeGreaterThan(fonts[4] ?? 99)
  })
  it('gains a lot when a large center is left off', () => {
    const all = layoutGrid(sections(STORE), measure).font
    const { 'Service and Engagement': _skipped, ...rest } = STORE
    const some = layoutGrid(
      sections({ ...rest, 'Service and Engagement': { 'Team Leaders': 4 } }),
      measure,
    ).font
    expect(some).toBeGreaterThan(all)
  })
  it('stays on one page however many there are', () => {
    const big = layoutGrid(sections({ Fulfillment: 900 }), measure)
    expect(big.ops.filter((o) => o.kind === 'entry')).toHaveLength(900)
    expect(big.columns).toBeLessThanOrEqual(6)
    expect(big.font).toBeGreaterThanOrEqual(4.2)
  })
  it('handles an empty page', () => {
    const empty = layoutGrid([], measure)
    expect(empty.ops).toEqual([])
    expect(empty.people).toBe(0)
  })
  it('makes a name that needs more room smaller type, so it is never cut off', () => {
    const wide = sections({ Fulfillment: 100 })
    const first = wide[0]?.groups[0]?.entries[0]
    if (first) first.name = 'Averyveryverylongname, Evenlongerfirstname'
    const normal = layoutGrid(sections({ Fulfillment: 100 }), measure).font
    expect(layoutGrid(wide, measure).font).toBeLessThan(normal)
  })
})

describe('someone who called out', () => {
  it('keeps their row, but is not in the count on the heading', () => {
    const list = sections({ Fulfillment: { '': 3, Tech: 3 } })
    const first = list[0]?.groups[1]?.entries[0]
    if (first) first.callOut = true
    const layout = layoutGrid(list, measure)
    expect(layout.ops.filter((o) => o.kind === 'entry')).toHaveLength(6)
    const sub = layout.ops.find((o) => o.kind === 'sub')
    expect(sub?.count).toBe(2)
  })
})
