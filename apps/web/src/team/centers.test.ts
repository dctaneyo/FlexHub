import { describe, expect, it } from 'vitest'
import {
  addCenter,
  centerName,
  centerOptions,
  centersOnDay,
  DEFAULT_CENTERS,
  inCenter,
  isOwned,
  leafName,
  removeCenter,
  resolveCenters,
  topCenter,
  toStored,
} from './centers'

describe('work centers', () => {
  it('treats empty and Fulfillment as ours, and anything else as not', () => {
    expect(isOwned(null)).toBe(true)
    expect(isOwned(undefined)).toBe(true)
    expect(isOwned('')).toBe(true)
    expect(isOwned('Fulfillment')).toBe(true)
    expect(isOwned('Market')).toBe(false)
    expect(isOwned('Specialty › Tech')).toBe(false)
  })
  it('stores Fulfillment as empty so every existing row already means it', () => {
    expect(toStored('Fulfillment')).toBeNull()
    expect(toStored('')).toBeNull()
    expect(toStored('Market')).toBe('Market')
    expect(centerName(null)).toBe('Fulfillment')
  })
  it('names the center a sub-center sits in', () => {
    expect(topCenter('Specialty › Tech')).toBe('Specialty')
    expect(leafName('Specialty › Tech')).toBe('Tech')
    expect(topCenter(null)).toBe('Fulfillment')
    expect(topCenter('Market')).toBe('Market')
  })
  it('uses the usual list when nothing is saved or what is saved is not a list', () => {
    expect(resolveCenters(undefined)).toEqual([...DEFAULT_CENTERS])
    expect(resolveCenters('Market')).toEqual([...DEFAULT_CENTERS])
  })
  it('keeps Fulfillment first, drops repeats and anything that is not text', () => {
    expect(resolveCenters(['Market', 'Fulfillment', 'Market', 7, ' ', 'Inbound'])).toEqual([
      'Fulfillment',
      'Market',
      'Inbound',
    ])
  })
  it('adds a center, taking a plain > to mean "inside"', () => {
    const list = ['Fulfillment', 'Specialty']
    expect(addCenter(list, 'Specialty>Tech')).toEqual({
      list: ['Fulfillment', 'Specialty', 'Specialty › Tech'],
    })
    expect(addCenter(list, '  AP  ')).toEqual({ list: ['Fulfillment', 'Specialty', 'AP'] })
  })
  it('says why a center cannot be added', () => {
    const list = ['Fulfillment', 'Market']
    expect(addCenter(list, ' ')).toEqual({ error: 'Enter a name.' })
    expect(addCenter(list, 'market')).toEqual({ error: 'That one is already on the list.' })
    expect(addCenter(list, 'x'.repeat(100))).toEqual({ error: 'That name is too long.' })
  })
  it('never removes Fulfillment', () => {
    expect(removeCenter(['Fulfillment', 'Market'], 'Fulfillment')).toEqual([
      'Fulfillment',
      'Market',
    ])
    expect(removeCenter(['Fulfillment', 'Market'], 'Market')).toEqual(['Fulfillment'])
  })
  it('offers a center someone has even after it was taken off the list', () => {
    const options = centerOptions(['Fulfillment', 'Market'], ['Old center', null, 'Market'])
    expect(options.map((o) => o.value)).toEqual(['Fulfillment', 'Market', 'Old center'])
  })
})

describe('centers on a day', () => {
  const day = [
    { workCenter: null },
    { workCenter: 'Market' },
    { workCenter: 'Specialty › Tech' },
    { workCenter: 'Specialty › VM' },
    { workCenter: null },
  ]
  it('counts the top-level centers with Fulfillment first, sub-centers inside their parent', () => {
    expect(centersOnDay(day)).toEqual([
      { name: 'Fulfillment', count: 2 },
      { name: 'Market', count: 1 },
      { name: 'Specialty', count: 2 },
    ])
  })
  it('says who is in one', () => {
    expect(day.filter((m) => inCenter(m, 'Specialty'))).toHaveLength(2)
    expect(day.filter((m) => inCenter(m, 'Fulfillment'))).toHaveLength(2)
  })
})
