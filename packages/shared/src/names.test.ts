import { describe, expect, it } from 'vitest'
import { displayName, type NamedPerson, splitName } from './names'
import { stableUuid } from './sync/uuid'

let n = 0
const p = (gridName: string, preferredName?: string, employeeId?: string): NamedPerson => ({
  id: `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`,
  gridName,
  preferredName,
  employeeId,
})

describe('splitName', () => {
  it('reads "Last, First Middle" and "First Last"', () => {
    expect(splitName('Doe, Jane Marie')).toEqual({ first: 'Jane', last: 'Doe' })
    expect(splitName('  Jane   Doe ')).toEqual({ first: 'Jane', last: 'Doe' })
    expect(splitName('Madonna')).toEqual({ first: 'Madonna', last: '' })
    expect(splitName('')).toEqual({ first: '', last: '' })
  })
})

describe('displayName', () => {
  it('uses the first name, or the preferred name when there is one', () => {
    const jane = p('Doe, Jane')
    const robert = p('Smith, Robert', 'Bobby')
    const roster = [jane, robert]
    expect(displayName(jane, roster)).toBe('Jane')
    expect(displayName(robert, roster)).toBe('Bobby')
  })

  it('adds the last initial only for people who would share a name', () => {
    const a = p('Doe, Jay')
    const b = p('Nakamura, Jay')
    const c = p('Lee, Kim')
    const roster = [a, b, c]
    expect(displayName(a, roster)).toBe('Jay D.')
    expect(displayName(b, roster)).toBe('Jay N.')
    expect(displayName(c, roster)).toBe('Kim')
  })

  it('treats a preferred name that matches someone’s first name as a collision', () => {
    const a = p('Doe, Jason', 'Jay')
    const b = p('Nakamura, Jay')
    expect(displayName(a, [a, b])).toBe('Jay D.')
    expect(displayName(b, [a, b])).toBe('Jay N.')
  })

  it('ignores case and counts team leads on the roster', () => {
    const a = p('Doe, JAY')
    const lead = p('Diaz, jay')
    expect(displayName(a, [a, lead])).toBe('JAY Do.')
    expect(displayName(lead, [a, lead])).toBe('jay Di.')
  })

  it('uses more letters when the initial is shared, then the employee ID', () => {
    const a = p('Davis, Sam')
    const b = p('Dunn, Sam')
    expect(displayName(a, [a, b])).toBe('Sam Da.')
    expect(displayName(b, [a, b])).toBe('Sam Du.')
    const x = p('Lee, Sam', undefined, '1234')
    const y = p('Lee, Sam', undefined, '5678')
    expect(displayName(x, [x, y])).toBe('Sam Lee #1234')
    expect(displayName(y, [x, y])).toBe('Sam Lee #5678')
  })

  it('says "no ID" for someone without one, instead of a code of ours', () => {
    const withId = p('Kah, Georgine', undefined, '3006')
    const without = p('Kah, Georgine')
    expect(displayName(withId, [withId, without])).toBe('Georgine Kah #3006')
    expect(displayName(without, [withId, without])).toBe('Georgine Kah (no ID)')
  })
  it('does not change when the same person appears in the roster', () => {
    const a = p('Doe, Jane')
    expect(displayName(a, [a, a])).toBe('Jane')
    expect(displayName(a, [])).toBe('Jane')
  })
})

describe('stableUuid', () => {
  it('gives the same id for the same text and different ids for different text', async () => {
    const one = await stableUuid('day:2026-12-06')
    expect(one).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
    expect(await stableUuid('day:2026-12-06')).toBe(one)
    expect(await stableUuid('day:2026-12-07')).not.toBe(one)
  })
})
