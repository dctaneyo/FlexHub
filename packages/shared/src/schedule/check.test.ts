import { describe, expect, it } from 'vitest'
import { checkEntry } from './check'

const shift = { startMin: 420, endMin: 930 } // 7:00a to 3:30p
const brk = (startMin: number) => ({ kind: 'break' as const, startMin, lengthMin: 15 })
const meal = (startMin: number) => ({ kind: 'meal' as const, startMin, lengthMin: 30 })

describe('checkEntry', () => {
  it('has nothing to say about a good break and meal', () => {
    expect(checkEntry(brk(540), shift, [])).toEqual([])
    expect(checkEntry(meal(660), shift, [], [{ kind: 'break', startMin: 540 }])).toEqual([])
  })
  it('flags a break outside its window', () => {
    expect(checkEntry(brk(480), shift, [])[0]).toMatch(/Too early.*1:45/)
    expect(checkEntry(brk(630), shift, [])[0]).toMatch(/Too late.*3:00/)
  })
  it('flags a meal that would start too late, before compliance', () => {
    expect(checkEntry(meal(420 + 345), shift, [])[0]).toMatch(/Too late.*5:30/)
    expect(checkEntry(meal(420 + 225), shift, [])[0]).toMatch(/Too early.*4:00/)
  })
  it('flags leaving in the last hour', () => {
    expect(checkEntry({ kind: 'break', startMin: 880, lengthMin: 15 }, shift, [])).toContain(
      'Break ends with less than an hour of the shift left (back by 2:30p).',
    )
  })
  it('flags a spike and a short or reversed break-to-meal gap', () => {
    expect(checkEntry(brk(540), shift, [{ startMin: 540, delta: 5 }])).toEqual([
      'During the 9:00a spike.',
    ])
    expect(checkEntry(meal(660), shift, [], [{ kind: 'break', startMin: 600 }])[0]).toMatch(
      /Only 1:00 after the break/,
    )
    expect(checkEntry(meal(660), shift, [], [{ kind: 'break', startMin: 720 }])).toContain(
      'The meal is before the break.',
    )
  })
})
