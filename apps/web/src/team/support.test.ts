import { describe, expect, it } from 'vitest'
import {
  addTask,
  editStint,
  endSupport,
  midnightOf,
  parseSupport,
  removeStint,
  shortName,
  startSupport,
  stintText,
  stintTimesProblem,
  supportingNow,
} from './support'

const at = (h: number, m = 0) => new Date(2032, 0, 10, h, m).getTime()

describe('support stints', () => {
  it('starts, says where, and ends with both times kept', () => {
    const going = startSupport([], 'Grocery', at(10, 15))
    expect(supportingNow(going)).toBe('Grocery')
    expect(stintText(going[0] as (typeof going)[number])).toBe('Grocery since 10:15a')
    const back = endSupport(going, at(12))
    expect(supportingNow(back)).toBeNull()
    expect(stintText(back[0] as (typeof back)[number])).toBe('Grocery 10:15a–12:00p')
  })
  it('ends the first when moved straight to another, and keeps earlier stints', () => {
    const once = endSupport(startSupport([], 'Grocery', at(9)), at(9, 30))
    const moved = startSupport(startSupport(once, 'Market', at(11)), 'Specialty › Tech', at(12))
    expect(moved.map((s) => [s.center, s.to])).toEqual([
      ['Grocery', at(9, 30)],
      ['Market', at(12)],
      ['Specialty › Tech', null],
    ])
    expect(stintText(moved[2] as (typeof moved)[number])).toBe('Tech since 12:00p')
  })
  it('reads only what looks like a stint', () => {
    expect(parseSupport(null)).toEqual([])
    expect(
      parseSupport([{ center: 'Grocery', from: 1, to: null }, { center: '' }, 'x', null]),
    ).toEqual([{ center: 'Grocery', from: 1, to: null }])
  })
})
describe('tasks and short names', () => {
  it('uses the short name from Settings on the sash, else the name inside its parent', () => {
    expect(shortName('Space Management', { 'Space Management': 'Space Mgmt' })).toBe('Space Mgmt')
    expect(shortName('Service and Engagement › Order Pickup', {})).toBe('Order Pickup')
    expect(shortName('Freight', {})).toBe('Freight')
  })
  it('adds a task once, whatever the letters', () => {
    expect(addTask(['Freight'], '  Pallet   pulls ')).toEqual({ list: ['Freight', 'Pallet pulls'] })
    expect(addTask(['Freight'], 'freight')).toEqual({ error: 'That one is already on the list.' })
    expect(addTask([], ' ')).toEqual({ error: 'Enter a name.' })
  })
})
describe('changing and deleting stints', () => {
  const list = endSupport(startSupport([], 'Freight', at(9)), at(10))
  const two = startSupport(list, 'RTS', at(11))
  const now = at(12)
  it('changes one stint and leaves the rest', () => {
    const next = editStint(two, 0, { from: at(9, 15), to: at(10, 30) })
    expect(next.map((s) => [s.center, s.from, s.to])).toEqual([
      ['Freight', at(9, 15), at(10, 30)],
      ['RTS', at(11), null],
    ])
  })
  it('refuses times that make no sense', () => {
    expect(stintTimesProblem(two, 0, { from: at(10), to: at(9) }, now)).toMatch(/end after/)
    expect(stintTimesProblem(two, 0, { from: at(9), to: null }, now)).toMatch(/latest/)
    expect(stintTimesProblem(two, 0, { from: at(9), to: at(11, 30) }, now)).toMatch(/after it/)
    expect(stintTimesProblem(two, 1, { from: at(9, 30), to: null }, now)).toMatch(/before it/)
    expect(stintTimesProblem(two, 1, { from: at(11), to: at(13) }, now)).toMatch(/later than now/)
    expect(stintTimesProblem(two, 1, { from: at(11), to: at(11, 45) }, now)).toBeNull()
  })
  it('deletes one, and deleting the open one puts them back on batches', () => {
    expect(supportingNow(removeStint(two, 1))).toBeNull()
    expect(removeStint(two, 0).map((s) => s.center)).toEqual(['RTS'])
  })
  it('counts times from the midnight before', () => {
    expect(midnightOf(at(9, 15))).toBe(at(0))
  })
})
