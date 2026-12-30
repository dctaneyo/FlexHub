import { describe, expect, it } from 'vitest'
import type { EntryRow } from '../schedule/model'
import type { Member } from '../team/roster'
import { floorInfo } from './floor'
import { needsYou } from './needs'
import { DEFAULT_LIMITS } from './timer'

const member = (id: string, name: string): Member => ({
  id,
  personId: `p-${id}`,
  gridName: name,
  preferredName: '',
  employeeId: '',
  name,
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
})
const entry = (
  id: string,
  shiftId: string,
  kind: 'break' | 'meal',
  startMin: number,
  extra: Partial<EntryRow> = {},
): EntryRow => ({
  id,
  shiftId,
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
const run = (
  members: Member[],
  entries: EntryRow[],
  nowMin: number,
  timers = new Map<string, number>(),
) => {
  const nowMs = at(Math.floor(nowMin / 60), nowMin % 60)
  const info = new Map(members.map((m) => [m.id, floorInfo(m, entries, nowMin, nowMs)]))
  return needsYou({ members, info, timers, limits: DEFAULT_LIMITS, nowMs })
}
describe('needsYou', () => {
  const ren = member('a', 'Ren')
  const sam = member('b', 'Sam')
  it('is empty when nothing needs anyone', () => {
    expect(run([ren, sam], [entry('b1', 'a', 'break', h(9))], h(7))).toEqual([])
  })
  it('does not list a break or meal that is merely due', () => {
    const entries = [entry('b1', 'a', 'break', h(9)), entry('m1', 'b', 'meal', h(10))]
    expect(run([ren, sam], entries, h(10, 2))).toEqual([])
  })
  it('lists a timer that is long or over, to stop', () => {
    const timers = new Map([
      ['a', 26 * 60_000],
      ['b', 31 * 60_000],
    ])
    const items = run([ren, sam], [], h(9), timers)
    expect(items.map((i) => [i.member.name, i.action, i.tone])).toEqual([
      ['Sam', 'stop', 'over'],
      ['Ren', 'stop', 'watch'],
    ])
  })
  it('lists someone due back from a break once their time is nearly up', () => {
    const out = entry('b1', 'a', 'break', h(9), { takenAt: at(9, 0) })
    expect(run([ren], [out], h(9, 5))).toEqual([])
    const [item] = run([ren], [out], h(9, 14))
    expect(item).toMatchObject({ action: 'back', text: 'Break till 9:15a' })
  })
  it('puts a meal not taken at 5.75 hours above everything, with the 6 hour mark', () => {
    const items = run(
      [ren, sam],
      [
        entry('b1', 'a', 'break', h(8)),
        entry('m1', 'a', 'meal', h(10)),
        entry('m2', 'b', 'meal', h(11, 50)),
      ],
      h(11, 50),
    )
    expect(items[0]).toMatchObject({
      member: { name: 'Ren' },
      action: 'send-meal',
      compliance: true,
      text: 'Meal by 12:00p',
    })
  })
})
