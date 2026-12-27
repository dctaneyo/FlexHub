import { describe, expect, it } from 'vitest'
import type { StoredRow } from '../sync/db'
import { type MemberForm, parseBadges, rosterFor, summary, validateMember } from './roster'

const DAY = 'day-1'
const row = (
  table: StoredRow['table'],
  id: string,
  fields: Record<string, unknown>,
): StoredRow => ({
  table,
  id,
  fields,
  clocks: {},
})
const person = (id: string, gridName: string, preferredName: string | null = null) =>
  row('people', id, { gridName, preferredName, employeeId: null })
const shift = (id: string, personId: string, startMin: number, extra = {}) =>
  row('dayTms', id, { dayId: DAY, personId, startMin, endMin: startMin + 510, ...extra })

describe('rosterFor', () => {
  const people = [
    person('p1', 'Doe, Jay'),
    person('p2', 'Nakamura, Jay'),
    person('p3', 'Lee, Kim', 'Kimmy'),
  ]
  it('lists the day’s team by start time, with schedule names', () => {
    const roster = rosterFor(DAY, people, [
      shift('t1', 'p2', 480),
      shift('t2', 'p3', 360),
      shift('t3', 'p1', 480, { isTl: true }),
      row('dayTms', 'other', { dayId: 'day-2', personId: 'p1', startMin: 0, endMin: 60 }),
    ])
    expect(roster.map((m) => [m.name, m.startMin])).toEqual([
      ['Kimmy', 360],
      ['Jay D.', 480],
      ['Jay N.', 480],
    ])
    expect(roster[1]?.isTl).toBe(true)
  })
  it('takes SFS from the day, so the same person can be on SFS one day and not the next', () => {
    const tia = [person('p9', 'Cole, Tia')]
    const monday = rosterFor(DAY, tia, [shift('m', 'p9', 360, { sfs: true })])
    const tuesday = rosterFor('day-2', tia, [
      row('dayTms', 't', { dayId: 'day-2', personId: 'p9', startMin: 360, endMin: 870 }),
    ])
    expect(monday[0]?.sfs).toBe(true)
    expect(tuesday[0]?.sfs).toBe(false)
  })
  it('reads the work center from the day and the usual one from the person', () => {
    const roster = rosterFor(
      DAY,
      [
        row('people', 'm1', { gridName: 'Ito, Mel', preferredName: null, homeCenter: 'Market' }),
        person('p1', 'Doe, Jay'),
      ],
      [
        shift('t1', 'm1', 360, { workCenter: 'Market' }),
        // A Market person on a Fulfillment shift for the day: ours, whatever their home.
        shift('t2', 'm1', 420, { workCenter: null }),
        shift('t3', 'p1', 480),
      ],
    )
    expect(roster.map((m) => [m.workCenter, m.homeCenter])).toEqual([
      ['Market', 'Market'],
      [null, 'Market'],
      [null, null],
    ])
  })
  it('is empty before the day exists', () => {
    expect(rosterFor(null, people, [shift('t1', 'p1', 360)])).toEqual([])
  })
  it('does not break when the person has not arrived yet', () => {
    const [member] = rosterFor(DAY, [], [shift('t1', 'missing', 360)])
    expect(member?.name).toBe('Unnamed')
  })
})

describe('summary', () => {
  it('counts working and called-out team members', () => {
    const base = { callOut: false } as never
    expect(summary([base, base])).toBe('2 working')
    expect(summary([base, { callOut: true } as never])).toBe('1 working, 1 called out')
    expect(summary([])).toBe('0 working')
  })
})

describe('parseBadges', () => {
  it('splits, upper-cases, trims and removes repeats', () => {
    expect(parseBadges('odtm, SE ,, odtm\ntl')).toEqual(['ODTM', 'SE', 'TL'])
    expect(parseBadges('')).toEqual([])
  })
})

describe('validateMember', () => {
  const form: MemberForm = {
    gridName: 'Doe, Jane',
    preferredName: '',
    employeeId: '',
    startMin: 360,
    endMin: 870,
    badges: '',
    isTl: false,
    callOut: false,
    sfs: false,
    training: false,
    partnerId: null,
    workCenter: null,
    homeCenter: null,
    arrivedMin: null,
    leftMin: null,
  }
  it('accepts a complete form, which has an ID', () => {
    expect(validateMember({ ...form, employeeId: '1234' }, [])).toEqual({})
  })
  it('asks for the ID, so nobody is added twice', () => {
    expect(validateMember(form, []).employeeId).toBe('Enter their 4-digit ID.')
    expect(validateMember({ ...form, employeeId: '  ' }, []).employeeId).toBe(
      'Enter their 4-digit ID.',
    )
  })
  it('names each problem', () => {
    const errors = validateMember(
      { ...form, gridName: ' ', employeeId: '12', startMin: null, endMin: null },
      [],
    )
    expect(Object.keys(errors).sort()).toEqual(['employeeId', 'endMin', 'gridName', 'startMin'])
  })
  it('needs the shift to end after it starts', () => {
    expect(validateMember({ ...form, endMin: 360 }, []).endMin).toBeDefined()
  })
  it('catches an ID that belongs to someone else', () => {
    const others = [{ id: 'x', gridName: 'Roe', employeeId: '1234' }]
    expect(validateMember({ ...form, employeeId: '1234' }, others).employeeId).toMatch(/already/)
  })
})

describe('someone with two shifts on one day', () => {
  it('is one person, so their name gets no mark to tell them from themselves', () => {
    const roster = rosterFor(
      DAY,
      [person('p1', 'Doe, Jay')],
      [shift('t1', 'p1', 360), shift('t2', 'p1', 840)],
    )
    expect(roster.map((m) => m.name)).toEqual(['Jay', 'Jay'])
  })
})

describe('helping and trained', () => {
  const people = [
    row('people', 'p1', { gridName: 'Doe, Jay', fulfillmentTrained: true }),
    person('p2', 'Lee, Kim'),
  ]
  it('reads trained from the person', () => {
    const roster = rosterFor(DAY, people, [shift('t1', 'p1', 360), shift('t2', 'p2', 420)])
    expect(roster.map((m) => [m.name, m.trained])).toEqual([
      ['Jay', true],
      ['Kim', false],
    ])
  })
  it('counts someone added by hand as helping, unless that was undone, and someone read from the grid as not', () => {
    const roster = rosterFor(DAY, people, [
      shift('t1', 'p1', 360, { source: 'manual' }),
      shift('t2', 'p2', 420, { source: 'manual', helping: false }),
      shift('t3', 'p2', 480, { source: 'import' }),
      shift('t4', 'p1', 540, { source: 'import', helping: true }),
    ])
    expect(roster.map((m) => m.helping)).toEqual([true, false, false, true])
  })
})
