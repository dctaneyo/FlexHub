import { describe, expect, it } from 'vitest'
import { filterOptions } from './filterOptions'

const team = [
  { value: '1258', label: 'Niah', keywords: 'Jos, Niah Cel' },
  { value: '7814', label: 'Leilani', keywords: 'Ala, Leilani' },
  { value: '4272', label: 'Kamalani', keywords: 'Kan, Kamalani' },
  { value: '6014', label: 'Jordan Kh.', keywords: 'Kha, Jordan' },
  { value: '5425', label: 'Jordan Ki.', keywords: 'Kim, Jordan' },
]

describe('filterOptions', () => {
  it('returns everything in the original order for an empty query', () => {
    expect(filterOptions(team, '').map((o) => o.value)).toEqual([
      '1258',
      '7814',
      '4272',
      '6014',
      '5425',
    ])
    expect(filterOptions(team, '   ').length).toBe(5)
  })

  it('ignores case and surrounding spaces', () => {
    expect(filterOptions(team, '  NIAH ').map((o) => o.label)).toEqual(['Niah'])
  })

  it('puts label prefixes before other matches', () => {
    expect(filterOptions(team, 'ka').map((o) => o.label)[0]).toBe('Kamalani')
  })

  it('matches the start of any word, in the label or the keywords', () => {
    expect(filterOptions(team, 'ki').map((o) => o.label)).toEqual(['Jordan Ki.'])
    expect(filterOptions(team, 'cel').map((o) => o.label)).toEqual(['Niah'])
  })

  it('ranks word and prefix matches ahead of mid-word matches', () => {
    // "ala" starts the keyword "Ala, Leilani" and sits inside "Kamalani".
    expect(filterOptions(team, 'ala').map((o) => o.label)).toEqual(['Leilani', 'Kamalani'])
  })

  it('keeps the original order among equally ranked matches', () => {
    expect(filterOptions(team, 'jordan').map((o) => o.value)).toEqual(['6014', '5425'])
  })

  it('returns nothing when nothing matches', () => {
    expect(filterOptions(team, 'zzz')).toEqual([])
  })

  it('works on options without keywords', () => {
    expect(filterOptions([{ value: 'a', label: 'Run' }], 'ru').length).toBe(1)
  })
})
