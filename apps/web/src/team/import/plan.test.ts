import type { ImportRow } from '@flexhub/shared'
import { describe, expect, it } from 'vitest'
import type { Member } from '../roster'
import { otherGroups, planImport } from './plan'

const row = (extra: Partial<ImportRow> = {}): ImportRow => ({
  group: 'FULFILLMENT',
  gridName: 'Doe, Jane',
  employeeId: '1234',
  badges: [],
  isTl: false,
  startMin: 360,
  endMin: 870,
  warnings: [],
  ...extra,
})
const member = (extra: Partial<Member> = {}): Member => ({
  id: 'shift-1',
  personId: 'p1',
  gridName: 'Doe, Jane',
  preferredName: '',
  employeeId: '1234',
  name: 'Jane',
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
const people = [{ id: 'p1', employeeId: '1234' }]

describe('planImport', () => {
  it('marks people not on the day as new', () => {
    const [item] = planImport([row()], [], [])
    expect(item).toMatchObject({ status: 'new', personId: null, memberId: null, selected: true })
  })
  it('finds a known person and their existing shift', () => {
    const [item] = planImport([row({ endMin: 900 })], people, [member()])
    expect(item).toMatchObject({ status: 'update', personId: 'p1', memberId: 'shift-1' })
  })
  it('says nothing changes when the day already matches, so importing twice is harmless', () => {
    const [item] = planImport([row({ badges: ['SE'] })], people, [member({ badges: ['SE'] })])
    expect(item?.status).toBe('same')
  })
  it('leaves rows with warnings unticked', () => {
    const [item] = planImport([row({ warnings: ['The times give 8.00 paid hours'] })], [], [])
    expect(item?.selected).toBe(false)
  })
  it('only takes the Fulfillment group, whatever its capitalisation', () => {
    const items = planImport(
      [row(), row({ group: 'Fulfillment', employeeId: '1' }), row({ group: 'PRESENTATION' })],
      [],
      [],
    )
    expect(items).toHaveLength(2)
  })
})

describe('otherGroups', () => {
  it('lists what was left out', () => {
    expect(
      otherGroups([
        row(),
        row({ group: 'PRESENTATION' }),
        row({ group: 'PRESENTATION' }),
        row({ group: 'PM LEAD' }),
      ]),
    ).toBe('PRESENTATION (2), PM LEAD (1)')
    expect(otherGroups([row()])).toBe('')
  })
})
