import { DEFAULT_RULES } from '@flexhub/shared'
import { describe, expect, it } from 'vitest'
import type { EntryRow } from '../schedule/model'
import type { Member } from '../team/roster'
import { bandOf, floorInfo } from './floor'

const member = (extra: Partial<Member> = {}): Member => ({
  id: 'a',
  personId: 'p-a',
  gridName: 'Ren',
  preferredName: '',
  employeeId: '',
  name: 'Ren',
  startMin: 360,
  endMin: 870,
  badges: [],
  isTl: false,
  callOut: false,
  sfs: false,
  training: false,
  partnerId: null,
  arrivedMin: null,
  leftMin: null,
  ...extra,
})
const entry = (
  id: string,
  kind: 'break' | 'meal',
  startMin: number,
  extra: Partial<EntryRow> = {},
): EntryRow => ({
  id,
  shiftId: 'a',
  kind,
  startMin,
  lengthMin: kind === 'break' ? 15 : 30,
  locked: false,
  reason: null,
  takenAt: null,
  ...extra,
})
const h = (hours: number, minutes = 0) => hours * 60 + minutes
const at = (hours: number, minutes = 0) => new Date(2031, 0, 5, hours, minutes).getTime()
describe('floorInfo', () => {
  const brk = entry('b', 'break', h(9, 30))
  // A meal already taken, so a long shift is not owed one and the tile has nothing else to say.
  const ate = entry('m0', 'meal', h(11), { takenAt: at(11) })
  it('is quiet when nothing is close', () => {
    expect(floorInfo(member(), [brk], h(8), at(8)).line).toBeNull()
  })
  it('says a break or meal is coming within half an hour, with its time', () => {
    expect(floorInfo(member(), [brk], h(9), at(9)).line).toMatchObject({
      kind: 'soon',
      text: 'Break 9:30a',
    })
  })
  it('says a break is due from its time on', () => {
    expect(floorInfo(member(), [brk], h(9, 30), at(9, 30)).line).toMatchObject({
      kind: 'due',
      text: 'Break 9:30a',
    })
    expect(floorInfo(member(), [brk], h(10, 5), at(10, 5)).line?.kind).toBe('due')
  })
  it('names the one that comes first as the next', () => {
    const meal = entry('m', 'meal', h(11))
    expect(floorInfo(member(), [meal, brk], h(8), at(8)).next?.id).toBe('b')
    expect(floorInfo(member(), [brk, meal], h(8), at(8)).next?.kind).toBe('break')
  })
  it('asks about a break planned an hour or more ago, and moves on to the next one', () => {
    const meal = entry('m', 'meal', h(11))
    const info = floorInfo(member(), [brk, meal], h(10, 45), at(10, 45))
    expect(info.missed.map((e) => e.id)).toEqual(['b'])
    expect(info.next?.id).toBe('m')
    expect(info.line).toMatchObject({ kind: 'soon', text: 'Meal 11:00a' })
    expect(floorInfo(member(), [brk], h(10, 30), at(10, 30)).line).toMatchObject({
      kind: 'missed',
      text: 'Break missed 9:30a',
    })
    expect(floorInfo(member(), [brk], h(10, 29), at(10, 29)).line?.kind).toBe('due')
  })
  it('lets the end of the shift speak ahead of a missed break', () => {
    expect(floorInfo(member(), [brk, ate], h(14), at(14)).line?.kind).toBe('ends')
  })
  it('treats a skipped break as done', () => {
    const skipped = entry('b', 'break', h(9, 30), { skippedAt: at(9, 40) })
    const info = floorInfo(member(), [skipped], h(10), at(10))
    expect(info.line).toBeNull()
    expect(info.next).toBeNull()
    expect(info.missed).toEqual([])
  })
  it('skips what was already taken when finding the next', () => {
    const taken = entry('b', 'break', h(9, 30), { takenAt: at(9, 30) })
    const meal = entry('m', 'meal', h(11))
    expect(floorInfo(member(), [taken, meal], h(11, 20), at(11, 20)).next?.id).toBe('m')
  })
  it('says who is out and when they are due back, until they are marked back', () => {
    const out = entry('b', 'break', h(9), { takenAt: at(9, 5) })
    expect(floorInfo(member(), [out], h(9, 10), at(9, 10))).toMatchObject({
      line: { kind: 'away', text: 'Break till 9:20a' },
      away: { id: 'b' },
    })
    const back = { ...out, returnedAt: at(9, 12) }
    expect(floorInfo(member(), [back], h(9, 13), at(9, 13)).line).toBeNull()
    expect(floorInfo(member(), [out], h(9, 30), at(9, 30)).line).toBeNull()
  })
  it('says a shift ends within the hour when nothing more pressing is going on', () => {
    expect(floorInfo(member(), [ate], h(14), at(14)).line).toMatchObject({
      kind: 'ends',
      text: 'Ends 2:30p',
    })
    expect(floorInfo(member(), [ate], h(13, 30), at(13, 30)).line?.text).toBe('Ends 2:30p')
    expect(floorInfo(member(), [ate], h(13, 29), at(13, 29)).line).toBeNull()
  })
  it('says the shift ended, for someone still timing past it', () => {
    expect(floorInfo(member(), [], h(14, 40), at(14, 40)).line).toMatchObject({
      kind: 'ends',
      text: 'Ended 2:30p',
    })
  })
  it('says someone went out early, with the minute they were sent', () => {
    const early = member({ leftMin: h(9, 7) })
    expect(floorInfo(early, [], h(9, 7), at(9, 7)).line).toMatchObject({
      kind: 'ends',
      text: 'Early out 9:07a',
    })
    expect(floorInfo(early, [], h(11), at(11)).line?.text).toBe('Early out 9:07a')
    // A planned early leave still ahead is just a shift end.
    const planned = member({ leftMin: h(13) })
    expect(floorInfo(planned, [ate], h(12, 30), at(12, 30)).line?.text).toBe('Ends 1:00p')
  })
  it('says when a shift starts, within the hour before it, until they are on the floor', () => {
    const late = member({ startMin: h(14), endMin: h(22) })
    expect(floorInfo(late, [], h(12, 59), at(12, 59)).line).toBeNull()
    expect(floorInfo(late, [], h(13), at(13)).line).toMatchObject({
      kind: 'starts',
      text: 'Starts 2:00p',
    })
    expect(floorInfo(late, [], h(13, 54), at(13, 54)).line?.kind).toBe('starts')
    expect(floorInfo(late, [], h(13, 55), at(13, 55)).line).toBeNull()
  })
  it('puts a break coming up ahead of the end of the shift', () => {
    const late = entry('b', 'break', h(14, 15))
    expect(floorInfo(member(), [late, ate], h(14), at(14)).line?.kind).toBe('soon')
  })
  it('says nothing about timing on a day that is not today', () => {
    expect(floorInfo(member(), [brk], null, at(9)).line).toBeNull()
  })
  describe('meals', () => {
    const meal = entry('m', 'meal', h(10))
    it('is quiet while the meal is more than half an hour off', () => {
      expect(floorInfo(member(), [meal], h(9, 20), at(9, 20)).mealAlert).toBeNull()
    })
    it('warns from 30 minutes before, and pulses from 15', () => {
      expect(floorInfo(member(), [meal], h(9, 30), at(9, 30)).mealAlert).toBe('soon')
      expect(floorInfo(member(), [meal], h(9, 44), at(9, 44)).mealAlert).toBe('soon')
      expect(floorInfo(member(), [meal], h(9, 45), at(9, 45)).mealAlert).toBe('urgent')
    })
    it('keeps pulsing once the meal is due, and when it looks missed', () => {
      expect(floorInfo(member(), [meal], h(10, 20), at(10, 20)).mealAlert).toBe('urgent')
      expect(floorInfo(member(), [meal], h(11, 30), at(11, 30)).mealAlert).toBe('urgent')
    })
    it('counts the latest a meal may start, even when the plan has it later', () => {
      // On at 6:00a the meal must start by 11:30a.
      const late = entry('m', 'meal', h(12))
      expect(floorInfo(member(), [late], h(11, 10), at(11, 10)).mealAlert).toBe('soon')
      expect(floorInfo(member(), [late], h(11, 20), at(11, 20)).mealAlert).toBe('urgent')
    })
    it('stops once the meal is taken, never for a skipped one, and ignores breaks', () => {
      const taken = entry('m', 'meal', h(10), { takenAt: at(10) })
      const skipped = entry('m', 'meal', h(10), { skippedAt: at(10) })
      expect(floorInfo(member(), [taken], h(10, 5), at(10, 5)).mealAlert).toBeNull()
      // A meal is not optional, so marking it skipped changes nothing.
      expect(floorInfo(member(), [skipped], h(10, 5), at(10, 5)).mealAlert).toBe('urgent')
      expect(floorInfo(member(), [brk], h(9, 30), at(9, 30)).mealAlert).toBeNull()
    })
    it('says nothing on another day or outside the shift', () => {
      expect(floorInfo(member(), [meal], null, at(10)).mealAlert).toBeNull()
      expect(floorInfo(member(), [meal], h(15), at(15)).mealAlert).toBeNull()
    })
    it('puts the time on a due or missed meal', () => {
      expect(floorInfo(member(), [meal], h(10, 5), at(10, 5)).line?.text).toBe('Meal 10:00a')
      expect(floorInfo(member(), [meal], h(11, 5), at(11, 5)).line?.text).toBe('Meal missed 10:00a')
    })
  })
})
describe('bandOf', () => {
  const m = member({ startMin: h(14), endMin: h(22) })
  it('puts someone going home within the hour above the rest', () => {
    expect(bandOf(m, h(20, 59), false)).toBe('main')
    expect(bandOf(m, h(21), false)).toBe('leaving')
    expect(bandOf(m, h(21, 59), false)).toBe('leaving')
  })
  it('keeps someone who is still timing on the floor, in the going home group, past the end', () => {
    expect(bandOf(m, h(22, 20), true)).toBe('leaving')
    expect(bandOf(m, h(22, 20), false)).toBe('later')
  })
  it('puts someone coming in within the hour below, until 5 minutes before they start', () => {
    expect(bandOf(m, h(12, 59), false)).toBe('later')
    expect(bandOf(m, h(13), false)).toBe('arriving')
    expect(bandOf(m, h(13, 54), false)).toBe('arriving')
    expect(bandOf(m, h(13, 55), false)).toBe('main')
  })
  it('does not sort on another day', () => {
    expect(bandOf(m, null, false)).toBe('main')
  })
})
describe('meal compliance on a tile', () => {
  const meal = entry('m', 'meal', h(10))
  it('takes over the tile at 5.75 hours with the meal not taken, naming the 6 hour mark', () => {
    expect(floorInfo(member(), [meal], h(11, 44), at(11, 44)).line?.kind).not.toBe('compliance')
    const info = floorInfo(member(), [meal], h(11, 45), at(11, 45))
    expect(info.line).toMatchObject({
      kind: 'compliance',
      label: 'Meal by',
      time: '12:00p',
    })
    expect(info.compliance).toEqual({ markMin: h(12) })
  })
  it('outranks being out on a break', () => {
    const out = entry('b', 'break', h(11, 40), { takenAt: at(11, 46) })
    expect(floorInfo(member(), [meal, out], h(11, 50), at(11, 50)).line?.kind).toBe('compliance')
  })
  it('goes away once the meal is taken', () => {
    const had = entry('m', 'meal', h(10), { takenAt: at(11, 50) })
    expect(floorInfo(member(), [had], h(11, 55), at(11, 55)).compliance).toBeNull()
    // With the warning switched off, a meal that was never logged says nothing of the kind.
    const quiet = floorInfo(member(), [meal], h(11, 50), at(11, 50), DEFAULT_RULES, false)
    expect(quiet.compliance).toBeNull()
    expect(quiet.line?.kind).not.toBe('compliance')
  })
})
