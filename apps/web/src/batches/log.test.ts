import { describe, expect, it } from 'vitest'
import type { Member } from '../team/roster'
import { buildLog, minuteOfDay } from './log'
import type { Batch } from './timer'

const min = (n: number) => n * 60_000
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
const batch = (
  id: string,
  shiftId: string,
  startedAt: number,
  stoppedAt: number | null,
): Batch => ({
  id,
  shiftId,
  startedAt,
  stoppedAt,
})
const group = (batches: Batch[]) => {
  const map = new Map<string, Batch[]>()
  for (const b of batches) map.set(b.shiftId, [...(map.get(b.shiftId) ?? []), b])
  return map
}

describe('buildLog', () => {
  const ren = member('a', 'Ren')
  const sam = member('b', 'Sam')
  const tia = member('c', 'Tia')

  it('lists only people with batches, in roster order, each person’s batches in the order they began', () => {
    const log = buildLog(
      [ren, sam, tia],
      group([
        batch('2', 'b', min(100), min(120)),
        batch('1', 'b', min(10), min(30)),
        batch('3', 'a', min(5), min(35)),
      ]),
      min(200),
    )
    expect(log.rows.map((r) => r.member.name)).toEqual(['Ren', 'Sam'])
    expect(log.rows[1]?.entries.map((e) => [e.number, e.id])).toEqual([
      [1, '1'],
      [2, '2'],
    ])
  })

  it('works out each batch’s length and flags the long ones', () => {
    const log = buildLog(
      [ren],
      group([
        batch('a', 'a', 0, min(24)),
        batch('b', 'a', min(30), min(55)),
        batch('c', 'a', min(60), min(91)),
      ]),
      min(200),
    )
    expect(log.rows[0]?.entries.map((e) => [e.ms / 60_000, e.status])).toEqual([
      [24, 'ok'],
      [25, 'watch'],
      [31, 'over'],
    ])
  })

  it('averages finished batches and counts those over 30, per person and for the day', () => {
    const log = buildLog(
      [ren, sam],
      group([
        batch('1', 'a', 0, min(20)),
        batch('2', 'a', min(30), min(70)), // 40 minutes
        batch('3', 'b', 0, min(30)),
      ]),
      min(500),
    )
    expect(log.rows[0]).toMatchObject({ finished: 2, averageMs: min(30) })
    expect(log.rows[1]).toMatchObject({ finished: 1, averageMs: min(30) })
    expect(log).toMatchObject({ finished: 3, averageMs: min(30), over: 1 })
  })

  it('shows a running batch but leaves it out of the totals', () => {
    const log = buildLog(
      [ren],
      group([batch('1', 'a', 0, min(20)), batch('2', 'a', min(30), null)]),
      min(45),
    )
    const [done, live] = log.rows[0]?.entries ?? []
    expect(done?.running).toBe(false)
    expect(live).toMatchObject({ running: true, ms: min(15) })
    expect(log).toMatchObject({ finished: 1, averageMs: min(20), over: 0 })
    expect(log.rows[0]?.finished).toBe(1)
  })

  it('has no average when nothing has finished, and is empty with no batches', () => {
    const live = buildLog([ren], group([batch('1', 'a', 0, null)]), min(5))
    expect(live.averageMs).toBeNull()
    expect(live.rows[0]?.averageMs).toBeNull()
    expect(buildLog([ren], new Map(), 0)).toEqual({
      rows: [],
      finished: 0,
      averageMs: null,
      over: 0,
    })
  })

  it('leaves out batches of people no longer on the day', () => {
    expect(buildLog([ren], group([batch('1', 'gone', 0, min(20))]), min(50)).rows).toEqual([])
  })
})

describe('minuteOfDay', () => {
  it('is the time on the device’s clock', () => {
    expect(minuteOfDay(new Date(2026, 11, 6, 8, 5, 40).getTime())).toBe(8 * 60 + 5)
  })
})
