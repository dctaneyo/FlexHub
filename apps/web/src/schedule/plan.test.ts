import { describe, expect, it } from 'vitest'
import type { Member } from '../team/roster'
import type { EntryRow } from './model'
import { needs } from './model'
import { planDay, shiftPreview } from './plan'

const h = (hours: number, minutes = 0) => hours * 60 + minutes
const member = (id: string, startMin: number, endMin: number): Member => ({
  id,
  personId: `p-${id}`,
  gridName: id,
  preferredName: '',
  employeeId: '',
  name: id,
  startMin,
  endMin,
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
const date = '2031-01-05'
const now = new Date(2031, 0, 5, 12, 30).getTime()
// Jay was 1p to 9p with a break at 3:15p and a meal at 5:30p, and is now 3p to 11p.
const entries = [
  entry('jb', 'jay', 'break', h(15, 15)),
  entry('jm', 'jay', 'meal', h(17, 30)),
  entry('ob', 'other', 'break', h(15, 15)),
  entry('om', 'other', 'meal', h(17, 30)),
]
const jay = member('jay', h(15), h(23))
const other = member('other', h(13), h(21))
describe('planning one person', () => {
  it('moves only their break and meal to fit the new hours, and leaves everyone else alone', () => {
    const { diff } = planDay({
      date,
      members: [jay, other],
      entries,
      spikes: [],
      now,
      only: 'jay',
    })
    expect(diff.update.length).toBeGreaterThan(0)
    expect(diff.update.every((u) => u.id === 'jb' || u.id === 'jm')).toBe(true)
    expect(diff.create.every((p) => p.shiftId === 'jay')).toBe(true)
    expect(diff.remove.every((id) => id === 'jb' || id === 'jm')).toBe(true)
    // The break now starts at least an hour and three quarters into the new shift.
    const moved = diff.update.find((u) => u.id === 'jb')
    expect(moved?.startMin).toBeGreaterThanOrEqual(h(15) + 105)
  })
  it('keeps one that was already taken', () => {
    const ate = entries.map((e) => (e.id === 'jm' ? { ...e, takenAt: now - 1000 } : e))
    const { diff } = planDay({
      date,
      members: [jay, other],
      entries: ate,
      spikes: [],
      now,
      only: 'jay',
    })
    expect(diff.update.some((u) => u.id === 'jm')).toBe(false)
    expect(diff.remove).not.toContain('jm')
  })
  it('says what will move, in words, before anything is written', () => {
    const lines = shiftPreview({
      date,
      member: jay,
      members: [jay, other],
      entries,
      spikes: [],
      now,
    })
    expect(lines.some((l) => l.startsWith('Break 3:15p to '))).toBe(true)
    expect(lines.some((l) => l.startsWith('Meal 5:30p to '))).toBe(true)
  })
  it('leaves a break and meal that still fit the new hours where they are', () => {
    const wider = member('jay', h(13), h(21))
    const fits = [entry('jb', 'jay', 'break', h(15)), entry('jm', 'jay', 'meal', h(17))]
    const { diff } = planDay({
      date,
      members: [wider],
      entries: fits,
      spikes: [],
      now,
      only: 'jay',
    })
    expect(diff.update).toEqual([])
  })
  it('says nothing when the new hours still fit', () => {
    const same = member('jay', h(13), h(21))
    const fits = [entry('jb', 'jay', 'break', h(15, 15)), entry('jm', 'jay', 'meal', h(17, 30))]
    const lines = shiftPreview({
      date,
      member: same,
      members: [same],
      entries: fits,
      spikes: [],
      now,
    })
    expect(lines).toEqual([])
  })
})

describe('another work center', () => {
  it('needs no break or meal, and leaves a rebuild with nothing to add for them', () => {
    const market = { ...member('mia', h(6), h(14.5)), workCenter: 'Market' }
    expect(needs(market).reason).toBe('other-center')
    expect(needs(market)).toMatchObject({ break: false, meal: false })
    // On a Fulfillment shift for the day, the same person is planned as anyone is.
    expect(needs({ ...market, workCenter: null }).reason).toBeNull()
    const { diff } = planDay({ date, members: [market], entries: [], spikes: [], now })
    expect(diff.create).toEqual([])
  })
})

describe('moving someone between work centers', () => {
  const ren = member('ren', h(6), h(14.5))
  const mine = [entry('rb', 'ren', 'break', h(8)), entry('rm', 'ren', 'meal', h(10))]
  it('takes their untaken break and meal off the schedule when they go to another center', () => {
    const moved = { ...ren, workCenter: 'Market' }
    const lines = shiftPreview({
      date,
      member: moved,
      members: [moved],
      entries: mine,
      spikes: [],
      now,
    })
    expect(lines).toEqual(['Break 8:00a is no longer needed', 'Meal 10:00a is no longer needed'])
  })
  it('plans a break and meal for someone who comes into Fulfillment', () => {
    const lines = shiftPreview({
      date,
      member: ren,
      members: [ren],
      entries: [],
      spikes: [],
      now: new Date(2031, 0, 5, 5, 0).getTime(),
    })
    expect(lines.map((l) => l.split(' ')[0])).toEqual(['Break', 'Meal'])
    expect(lines.every((l) => l.includes('added'))).toBe(true)
  })
})
