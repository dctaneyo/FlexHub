import { describe, expect, it } from 'vitest'
import { DEFAULT_CENTERS } from '../team/centers'
import type { Member } from '../team/roster'
import { buildSections, printChoices, shiftHours } from './model'

const m = (id: string, extra: Partial<Member> = {}): Member => ({
  id,
  personId: `p-${id}`,
  gridName: `Name, ${id}`,
  preferredName: '',
  employeeId: '',
  name: id,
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
const day = [
  m('a', { startMin: 480 }),
  m('b', { startMin: 360 }),
  m('c', { workCenter: 'Specialty › Tech', trained: true }),
  m('d', { workCenter: 'Specialty', trained: true }),
  m('e', { workCenter: 'Market', trained: false }),
  m('f', { workCenter: 'Fulfillment', trained: true }),
  m('g', { workCenter: 'Service and Engagement › Team Leaders', isTl: true, badges: ['TL', 'SE'] }),
  m('h', { workCenter: 'Market', callOut: true }),
]
const none = new Set<string>()

describe('buildSections', () => {
  it('puts Fulfillment first and the rest in the order of the list', () => {
    expect(buildSections(day, DEFAULT_CENTERS, none).map((s) => s.center)).toEqual([
      'Fulfillment',
      'Market',
      'Service and Engagement',
      'Specialty',
    ])
  })
  it('lists people in shift order within a center', () => {
    const [fulfillment] = buildSections(day, DEFAULT_CENTERS, none)
    expect(fulfillment?.groups[0]?.entries.map((e) => e.id)).toEqual(['b', 'f', 'a'])
  })
  it('keeps someone who called out, struck through and marked, and counts only who is working', () => {
    const market = buildSections(day, DEFAULT_CENTERS, none).find((s) => s.center === 'Market')
    expect(market?.groups[0]?.entries.map((e) => [e.id, e.callOut, e.badges])).toEqual([
      ['e', false, []],
      ['h', true, ['C/O']],
    ])
    expect(market?.count).toBe(1)
  })
  it('puts C/O before the other badges', () => {
    const lead = buildSections(
      [m('x', { callOut: true, isTl: true, badges: ['SE'] })],
      DEFAULT_CENTERS,
      none,
    )
    expect(lead[0]?.groups[0]?.entries[0]?.badges).toEqual(['C/O', 'TL', 'SE'])
  })
  it('puts a center’s own people before its sub-centers', () => {
    const specialty = buildSections(day, DEFAULT_CENTERS, none).find(
      (s) => s.center === 'Specialty',
    )
    expect(specialty?.groups.map((g) => g.sub)).toEqual([null, 'Tech'])
    expect(specialty?.count).toBe(2)
  })
  it('hides what is hidden, a sub-center on its own or a whole center', () => {
    const hideTech = buildSections(day, DEFAULT_CENTERS, new Set(['Specialty › Tech']))
    expect(hideTech.find((s) => s.center === 'Specialty')?.count).toBe(1)
    const hideAll = buildSections(day, DEFAULT_CENTERS, new Set(['Specialty', 'Specialty › Tech']))
    expect(hideAll.find((s) => s.center === 'Specialty')).toBeUndefined()
  })
  it('marks as trained only people working outside Fulfillment', () => {
    const entries = buildSections(day, DEFAULT_CENTERS, none).flatMap((s) =>
      s.groups.flatMap((g) => g.entries),
    )
    expect(
      entries
        .filter((e) => e.trained)
        .map((e) => e.id)
        .sort(),
    ).toEqual(['c', 'd'])
  })
  it('puts the team lead badge first, once', () => {
    const entries = buildSections(day, DEFAULT_CENTERS, none).flatMap((s) =>
      s.groups.flatMap((g) => g.entries),
    )
    expect(entries.find((e) => e.id === 'g')?.badges).toEqual(['TL', 'SE'])
    const lead = buildSections([m('x', { isTl: true, badges: ['SE'] })], DEFAULT_CENTERS, none)
    expect(lead[0]?.groups[0]?.entries[0]?.badges).toEqual(['TL', 'SE'])
  })
  it('puts a center the list does not have after the ones it has', () => {
    const odd = [...day, m('z', { workCenter: 'Pharmacy' })]
    const centers = buildSections(odd, DEFAULT_CENTERS, none).map((s) => s.center)
    expect(centers[centers.length - 1]).toBe('Pharmacy')
  })
})

describe('printChoices', () => {
  it('lists each center with how many are in it, and the sub-centers inside', () => {
    const choices = printChoices(day, DEFAULT_CENTERS)
    expect(choices.map((c) => [c.center, c.count])).toEqual([
      ['Fulfillment', 3],
      ['Market', 1],
      ['Service and Engagement', 1],
      ['Specialty', 2],
    ])
    expect(choices.find((c) => c.center === 'Specialty')?.leaves).toEqual([
      { key: 'Specialty', label: 'Specialty', count: 1 },
      { key: 'Specialty › Tech', label: 'Tech', count: 1 },
    ])
  })
})

describe('shiftHours', () => {
  it('counts the whole shift, the meal included', () => {
    expect(shiftHours(360, 870)).toBe('8.5')
    expect(shiftHours(300, 600)).toBe('5')
    expect(shiftHours(1305, 1500)).toBe('3.25')
    expect(shiftHours(1260, 1740)).toBe('8')
  })
})
