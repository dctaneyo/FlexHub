import { describe, expect, it } from 'vitest'
import { quickActions, todayToggle } from './quick'
import type { Member } from './roster'

const member = (extra: Partial<Member> = {}): Member => ({
  id: 'a',
  personId: 'p',
  gridName: 'Alva, Ren',
  preferredName: '',
  employeeId: '',
  name: 'Ren',
  startMin: 420,
  endMin: 930,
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
const ids = (m: Member, now: number | null) => quickActions(m, now).map((a) => a.id)

describe('quickActions', () => {
  it('offers call-out, arrived, leaving and training on today', () => {
    expect(ids(member(), 500)).toEqual(['call-out', 'arrived', 'early-out', 'training-on'])
  })
  it('leaves out arriving and leaving on any other day', () => {
    expect(ids(member(), null)).toEqual(['call-out', 'training-on'])
  })
  it('swaps each switch for its opposite once it is on', () => {
    expect(ids(member({ training: true }), 500)).toContain('training-off')
    expect(ids(member({ callOut: true }), 500)).toEqual(['back-in'])
  })
  it('leaves a team lead only the call-out', () => {
    expect(ids(member({ isTl: true }), 500)).toEqual(['call-out'])
  })
  it('rounds arriving to the nearest quarter hour, and sends someone out early at this very minute', () => {
    const [, arrived, earlyOut] = quickActions(member(), 8 * 60 + 7)
    expect(arrived?.patch).toEqual({ arrivedMin: 480 })
    expect(earlyOut?.patch).toEqual({ leftMin: 8 * 60 + 7 })
    expect(earlyOut?.label).toBe('Early Out')
    expect(quickActions(member(), 8 * 60 + 9)[1]?.patch).toEqual({ arrivedMin: 495 })
  })
  it('never makes someone leave at or before the minute they started', () => {
    const [, , leaving] = quickActions(member({ arrivedMin: 600 }), 9 * 60)
    expect(leaving?.patch.leftMin).toBe(601)
  })
  it('says what happened, and marks the call-out as the careful one', () => {
    const [call] = quickActions(member(), null)
    expect(call).toMatchObject({
      message: 'Ren called out',
      destructive: true,
      affectsSchedule: true,
    })
  })
})

describe('todayToggle', () => {
  const m = { name: 'Ren', callOut: false } as never
  it('says what was done, and whether the schedule may need to follow', () => {
    expect(todayToggle(m, 'callOut', true)).toMatchObject({
      patch: { callOut: true },
      message: 'Ren called out',
      affectsSchedule: true,
    })
    expect(todayToggle(m, 'isTl', false)).toMatchObject({
      patch: { isTl: false },
      message: 'Ren is not team lead today',
    })
    expect(todayToggle(m, 'sfs', true).affectsSchedule).toBe(false)
  })
})
