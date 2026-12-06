import { describe, expect, it } from 'vitest'
import { sameName, suggestions } from './quickAdd'

const person = (
  id: string,
  gridName: string,
  preferredName: string | null = null,
  employeeId: string | null = null,
) => ({
  id,
  gridName,
  preferredName,
  employeeId,
})
const people = [
  person('1', 'Pickup, Jo'),
  person('2', 'Kahale, Noelani', 'Niah', '7001'),
  person('3', 'Jones, Pat'),
  person('4', 'Pak, Jo'),
]

describe('suggestions', () => {
  it('offers nothing until something is typed', () => {
    expect(suggestions('', people, new Set())).toEqual([])
    expect(suggestions('   ', people, new Set())).toEqual([])
  })
  it('matches the start of any word of the name, in either order', () => {
    expect(suggestions('pic', people, new Set()).map((p) => p.id)).toEqual(['1'])
    expect(suggestions('jo', people, new Set()).map((p) => p.id)).toEqual(['3', '4', '1'])
    expect(suggestions('Pickup, Jo', people, new Set()).map((p) => p.id)).toEqual(['1'])
  })
  it('matches a nickname and an employee ID', () => {
    expect(suggestions('nia', people, new Set()).map((p) => p.id)).toEqual(['2'])
    expect(suggestions('70', people, new Set()).map((p) => p.id)).toEqual(['2'])
  })
  it('leaves out anyone already on the day, and never matches the middle of a word', () => {
    expect(suggestions('jo', people, new Set(['1'])).map((p) => p.id)).toEqual(['3', '4'])
    expect(suggestions('ickup', people, new Set())).toEqual([])
  })
  it('shows only a few', () => {
    const many = Array.from({ length: 12 }, (_, i) => person(`m${i}`, `Smith, A${i}`))
    expect(suggestions('smith', many, new Set())).toHaveLength(5)
  })
})

describe('sameName', () => {
  it('finds someone known by exactly that name, ignoring case and spacing', () => {
    expect(sameName('  pickup,   JO ', people, new Set())?.id).toBe('1')
  })
  it('does not match part of a name, or someone already on the day', () => {
    expect(sameName('Pickup', people, new Set())).toBeUndefined()
    expect(sameName('Pickup, Jo', people, new Set(['1']))).toBeUndefined()
  })
})
