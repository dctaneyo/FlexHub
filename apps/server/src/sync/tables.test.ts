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
