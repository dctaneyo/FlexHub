import { describe, expect, it } from 'vitest'
import { relink } from './links'

const links = (pairs: Array<[string, string | null]>) => new Map(pairs)

describe('relink', () => {
  it('links two people from both sides', () => {
    const r = relink(
      'a',
      'b',
      links([
        ['a', null],
        ['b', null],
      ]),
    )
    expect([...r]).toEqual(
      expect.arrayContaining([
        ['a', 'b'],
        ['b', 'a'],
      ]),
    )
  })
  it('frees the old partner when someone is linked to a new one', () => {
    const r = relink(
      'a',
      'c',
      links([
        ['a', 'b'],
        ['b', 'a'],
        ['c', null],
      ]),
    )
    expect(r.get('b')).toBeNull()
    expect(r.get('a')).toBe('c')
    expect(r.get('c')).toBe('a')
  })
  it('frees the new partner’s old partner too', () => {
    const r = relink(
      'a',
      'c',
      links([
        ['a', null],
        ['c', 'd'],
        ['d', 'c'],
      ]),
    )
    expect(r.get('d')).toBeNull()
    expect(r.get('c')).toBe('a')
  })
  it('unlinks from both sides', () => {
    const r = relink(
      'a',
      null,
      links([
        ['a', 'b'],
        ['b', 'a'],
      ]),
    )
    expect(r.get('a')).toBeNull()
    expect(r.get('b')).toBeNull()
  })
  it('ignores a link to oneself and leaves a one-sided stale link alone', () => {
    expect(relink('a', 'a', links([['a', null]])).get('a')).toBeNull()
    // b says it is with someone else; a's old link to b is not b's to give up.
    const r = relink(
      'a',
      null,
      links([
        ['a', 'b'],
        ['b', 'x'],
      ]),
    )
    expect(r.has('b')).toBe(false)
  })
  it('makes no change when nothing changes', () => {
    const r = relink(
      'a',
      'b',
      links([
        ['a', 'b'],
        ['b', 'a'],
      ]),
    )
    expect(r.get('a')).toBe('b')
    expect(r.get('b')).toBe('a')
    expect(r.size).toBe(2)
  })
})
