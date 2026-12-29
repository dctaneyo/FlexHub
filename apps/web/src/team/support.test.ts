import { describe, expect, it } from 'vitest'
import {
  addTask,
  endSupport,
  parseSupport,
  shortName,
  startSupport,
  stintText,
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
