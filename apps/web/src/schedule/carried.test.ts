import { describe, expect, it } from 'vitest'
import type { Member } from '../team/roster'
import { carriedForSchedule } from './span'

const night = (id: string, workCenter?: string): Member => ({
  id,
  personId: `p-${id}`,
  gridName: id,
  preferredName: '',
  employeeId: '',
  name: id,
  startMin: 21 * 60,
  endMin: 26 * 60,
  badges: [],
  isTl: false,
  callOut: false,
  sfs: false,
  training: false,
  partnerId: null,
  arrivedMin: null,
  leftMin: null,
  ...(workCenter ? { workCenter } : {}),
})
describe('the night before on the schedule', () => {
  it('carries over only Fulfillment people still working after midnight', () => {
    const out = carriedForSchedule(
      [night('Ren'), night('Sam', 'Fulfillment'), night('Lee', 'Inbound'), night('Dee', 'Market')],
      [],
    )
    expect(out.map((c) => c.name)).toEqual(['Ren', 'Sam'])
  })
})
