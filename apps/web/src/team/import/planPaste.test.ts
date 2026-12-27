import type { PasteRow } from '@flexhub/shared'
import { describe, expect, it } from 'vitest'
import type { Member } from '../roster'
import { missingCenters, planPaste } from './planPaste'

const row = (id: string, extra: Partial<PasteRow> = {}): PasteRow => ({
  center: 'Fulfillment',
  gridName: `Name, ${id}`,
  employeeId: id,
  badges: [],
  isTl: false,
  startMin: 360,
  endMin: 870,
  split: false,
  warnings: [],
  ...extra,
})
const member = (id: string, personId: string, extra: Partial<Member> = {}): Member => ({
  id,
  personId,
  gridName: 'x',
  preferredName: '',
  employeeId: '',
  name: 'x',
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
  workCenter: null,
  ...extra,
})
const people = [{ id: 'p1', employeeId: '1001' }]

describe('planPaste', () => {
  it('says a person is new when they are not on the day', () => {
    const [item] = planPaste([row('1001')], people, [])
    expect(item).toMatchObject({ status: 'new', personId: 'p1', memberId: null })
    expect(planPaste([row('9999')], people, [])[0]?.personId).toBeNull()
  })
  it('says nothing changes when the same grid is pasted again', () => {
    const items = planPaste([row('1001', { badges: ['SE', 'm'] })], people, [
      member('s1', 'p1', { badges: ['m', 'SE'] }),
    ])
    expect(items[0]).toMatchObject({ status: 'same', memberId: 's1' })
  })
  it('says a shift changed when the hours, badges or work center differ', () => {
    const on = [member('s1', 'p1')]
    expect(planPaste([row('1001', { endMin: 900 })], people, on)[0]?.status).toBe('update')
    expect(planPaste([row('1001', { badges: ['SE'] })], people, on)[0]?.status).toBe('update')
    expect(planPaste([row('1001', { isTl: true })], people, on)[0]?.status).toBe('update')
    const market = [member('s1', 'p1', { workCenter: 'Specialty › Tech' })]
    expect(
      planPaste([row('1001', { center: 'Specialty › Style' })], people, market)[0]?.status,
    ).toBe('update')
  })
  it('matches a shift by the work center it is in, so two shifts in two centers stay two', () => {
    const on = [
      member('s1', 'p1', { workCenter: 'General Merchandise', startMin: 300, endMin: 540 }),
    ]
    const items = planPaste(
      [
        row('1001', { center: 'General Merchandise', startMin: 300, endMin: 540 }),
        row('1001', { center: 'Fulfillment', startMin: 540, endMin: 810 }),
      ],
      people,
      on,
    )
    expect(items.map((i) => [i.status, i.memberId])).toEqual([
      ['same', 's1'],
      ['new', null],
    ])
  })
  it('uses each shift on the day once', () => {
    const items = planPaste(
      [row('1001', { startMin: 360, endMin: 600 }), row('1001', { startMin: 840, endMin: 1080 })],
      people,
      [member('s1', 'p1')],
    )
    expect(items.map((i) => i.memberId)).toEqual(['s1', null])
  })
})

describe('missingCenters', () => {
  it('lists the centers the list does not have, with the one they are inside first', () => {
    const list = ['Fulfillment', 'Specialty']
    expect(
      missingCenters(
        [row('1', { center: 'Specialty › Tech' }), row('2', { center: 'Pharmacy › Techs' })],
        list,
      ),
    ).toEqual(['Specialty › Tech', 'Pharmacy', 'Pharmacy › Techs'])
  })
  it('lists each once, and nothing when all are there', () => {
    expect(missingCenters([row('1'), row('2')], ['Fulfillment'])).toEqual([])
    expect(
      missingCenters([row('1', { center: 'A' }), row('2', { center: 'A' })], ['Fulfillment']),
    ).toEqual(['A'])
  })
})

describe('someone who is on the day in a different work center', () => {
  it('has their shift moved to where the grid says, not a second shift added', () => {
    const on = [member('s1', 'p1', { workCenter: null })]
    const [item] = planPaste([row('1001', { center: 'Inbound' })], people, on)
    expect(item).toMatchObject({ status: 'update', memberId: 's1' })
  })
  it('moves the shift nearest in time when there is more than one', () => {
    const on = [
      member('early', 'p1', { workCenter: null, startMin: 300, endMin: 540 }),
      member('late', 'p1', { workCenter: null, startMin: 840, endMin: 1080 }),
    ]
    const items = planPaste(
      [row('1001', { center: 'Inbound', startMin: 870, endMin: 1080 })],
      people,
      on,
    )
    expect(items[0]?.memberId).toBe('late')
  })
  it('still adds a second shift for a second row when there is no other shift to move', () => {
    const on = [member('s1', 'p1', { workCenter: null })]
    const items = planPaste(
      [row('1001', { center: 'Inbound', startMin: 300, endMin: 540 }), row('1001')],
      people,
      on,
    )
    expect(items.map((i) => [i.status, i.memberId])).toEqual([
      ['new', null],
      ['same', 's1'],
    ])
  })
})
