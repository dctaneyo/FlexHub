import { describe, expect, it } from 'vitest'
import { placePopover } from './placePopover'

const viewport = { width: 390, height: 844 }
const size = { width: 200, height: 160 }

describe('placePopover', () => {
  it('opens below the trigger, aligned to its right edge', () => {
    const anchor = { left: 300, top: 100, right: 348, bottom: 148, width: 48, height: 48 }
    const result = placePopover({ anchor, size, viewport })
    expect(result.placement).toBe('below')
    expect(result.top).toBe(148 + 4)
    expect(result.left).toBe(348 - 200)
  })

  it('flips above when there is no room below', () => {
    const anchor = { left: 300, top: 760, right: 348, bottom: 808, width: 48, height: 48 }
    const result = placePopover({ anchor, size, viewport })
    expect(result.placement).toBe('above')
    expect(result.top).toBe(760 - 4 - 160)
  })

  it('stays inside the screen horizontally', () => {
    const farLeft = { left: 0, top: 100, right: 48, bottom: 148, width: 48, height: 48 }
    expect(placePopover({ anchor: farLeft, size, viewport }).left).toBe(8)
    const farRight = { left: 350, top: 100, right: 398, bottom: 148, width: 48, height: 48 }
    expect(placePopover({ anchor: farRight, size, viewport }).left).toBe(390 - 8 - 200)
  })

  it('prefers the roomier side when neither fits', () => {
    const tall = { width: 200, height: 700 }
    const anchor = { left: 100, top: 300, right: 148, bottom: 348, width: 48, height: 48 }
    const result = placePopover({ anchor, size: tall, viewport })
    expect(result.placement).toBe('below')
    expect(result.maxHeight).toBe(844 - 348 - 4 - 8)
  })

  it('reports a max height so a long menu scrolls instead of leaving the screen', () => {
    const anchor = { left: 100, top: 100, right: 148, bottom: 148, width: 48, height: 48 }
    expect(placePopover({ anchor, size, viewport }).maxHeight).toBeGreaterThanOrEqual(160)
  })
})
