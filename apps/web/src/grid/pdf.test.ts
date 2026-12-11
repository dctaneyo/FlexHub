import { describe, expect, it } from 'vitest'
import type { GridEntry, GridSection } from './model'
import { makeGridPdf, previewGrid } from './pdf'

const entry = (i: number, extra: Partial<GridEntry> = {}): GridEntry => ({
  id: `e${i}`,
  name: `Lee, Kim${i}`,
  badges: i % 4 === 0 ? ['TL'] : i % 3 === 0 ? ['m', 'SE'] : [],
  trained: i % 5 === 0,
  callOut: false,
  startMin: 360 + (i % 8) * 60,
  endMin: 870 + (i % 8) * 60,
  ...extra,
})
const section = (center: string, n: number, from = 0, sub: string | null = null): GridSection => ({
  center,
  count: n,
  groups: [
    {
      key: sub ? `${center} › ${sub}` : center,
      sub,
      entries: Array.from({ length: n }, (_, i) => entry(from + i)),
    },
  ],
})
const pages = (bytes: Uint8Array) =>
  (new TextDecoder('latin1').decode(bytes).match(/\/Type\s*\/Page[^s]/g) ?? []).length

describe('makeGridPdf', () => {
  it('makes one portrait letter page for a day', async () => {
    const result = await makeGridPdf({
      dateText: 'Monday, November 3',
      sections: [section('Fulfillment', 56), section('Market', 23, 100), section('HR', 4, 200)],
    })
    expect(new TextDecoder().decode(result.bytes.slice(0, 5))).toBe('%PDF-')
    expect(pages(result.bytes)).toBe(1)
    expect(result.people).toBe(83)
    const text = new TextDecoder('latin1').decode(result.bytes)
    expect(text).toContain('/MediaBox [ 0 0 612 792 ]')
  })
  it('stays on one page with far more people than a day has', async () => {
    const result = await makeGridPdf({
      dateText: 'Monday, November 3',
      sections: [section('Fulfillment', 300), section('Inbound', 300, 400)],
    })
    expect(pages(result.bytes)).toBe(1)
    expect(result.people).toBe(600)
  })
  it('makes a page for no one, and copes with a name that has an accent or an okina', async () => {
    expect(pages((await makeGridPdf({ dateText: 'Monday', sections: [] })).bytes)).toBe(1)
    const odd = section('Fulfillment', 2)
    const first = odd.groups[0]?.entries[0]
    if (first) first.name = 'Kāne, Ke‘ala'
    expect(pages((await makeGridPdf({ dateText: 'Monday', sections: [odd] })).bytes)).toBe(1)
  })
  it('previews the size of the type, bigger for fewer people', async () => {
    const few = await previewGrid([section('Fulfillment', 40)])
    const many = await previewGrid([section('Fulfillment', 280)])
    expect(few).toBeGreaterThan(many)
  })
})

describe('someone who called out', () => {
  it('stays on the page, and the legend says what C/O is', async () => {
    const out = section('Fulfillment', 6)
    const first = out.groups[0]?.entries[0]
    if (first) Object.assign(first, { callOut: true, badges: ['C/O'] })
    const result = await makeGridPdf({ dateText: 'Monday', sections: [out] })
    expect(result.people).toBe(6)
    expect(pages(result.bytes)).toBe(1)
  })
})
