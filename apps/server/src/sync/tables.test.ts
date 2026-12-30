import { describe, expect, it } from 'vitest'
import { validFields } from './tables'

describe('validFields: support stints on a day row', () => {
  it('takes a list of stints, open or closed', () => {
    expect(
      validFields('dayTms', {
        support: [
          { center: 'Grocery', from: 1_700_000_000_000, to: 1_700_000_600_000 },
          { center: 'Specialty › Tech', from: 1_700_001_000_000, to: null },
        ],
      }),
    ).toBe(true)
    expect(validFields('dayTms', { support: [] })).toBe(true)
    expect(validFields('dayTms', { support: null })).toBe(true)
  })
  it('refuses anything else', () => {
    const bad = [
      'Grocery',
      [{ center: '', from: 1, to: null }],
      [{ center: 'Grocery', from: 1.5, to: null }],
      [{ center: 'Grocery', from: 10, to: 5 }],
      [{ center: 'Grocery', from: 1, to: null, extra: true }],
      [{ center: 'x'.repeat(81), from: 1, to: null }],
      Array.from({ length: 21 }, () => ({ center: 'Grocery', from: 1, to: 2 })),
    ]
    for (const support of bad) expect(validFields('dayTms', { support })).toBe(false)
  })
})

describe('validFields: who a note is about, and where it sits', () => {
  const id = '0190a000-0000-7000-8000-000000000001'

  it('takes a list of ids, an indent and a position', () => {
    expect(validFields('notes', { people: [id], depth: 2, position: 1_800_000_000_000_000 })).toBe(
      true,
    )
    expect(validFields('notes', { people: [] })).toBe(true)
    expect(validFields('notes', { people: null })).toBe(true)
  })

  it('refuses anything else as the list', () => {
    for (const people of [id, ['sam'], [1], { id }, Array(101).fill(id)])
      expect(validFields('notes', { people })).toBe(false)
    expect(validFields('notes', { depth: null })).toBe(false)
    expect(validFields('notes', { position: 1.5 })).toBe(false)
  })
})
