import { describe, expect, it } from 'vitest'
import type { Candidate } from './detect'
import {
  canIndent,
  deriveTags,
  positionBetween,
  questions,
  type Session,
  withChildren,
} from './lines'
import { hasWord, resolveWords, USUAL_WORDS } from './words'

const c = (id: string, label: string, last = ''): Candidate => ({
  id,
  label,
  last,
  tier: 0,
  names: [label.split(' ')[0] as string],
})
const team = [
  c('ren', 'Ren'),
  c('sam', 'Sam'),
  c('lee', 'Lee'),
  c('moe', 'Moe'),
  c('alexm', 'Alex M.', 'Moreno'),
  c('alexr', 'Alex R.', 'Reyes'),
]
const session = (base: Partial<Session['base']> = {}, more: Partial<Session> = {}): Session => ({
  id: 'n',
  base: { body: '', people: [], kind: null, isTask: false, pinned: false, ...base },
  added: [],
  removed: [],
  picks: {},
  ...more,
})
const read = (s: Session, text: string) => deriveTags(s, text, team, USUAL_WORDS)

describe('a line’s tags', () => {
  it('tags everyone named on it', () => {
    expect(read(session(), 'great job ren, sam, lee and moe for helping Market')).toEqual({
      people: ['ren', 'sam', 'lee', 'moe'],
      kind: 'recognition',
      isTask: false,
      pinned: false,
    })
  })

  it('asks between two with one name, and takes both when each is named', () => {
    expect(read(session(), 'alex was late').people).toEqual([])
    expect(questions('alex was late', [], team, USUAL_WORDS).map((p) => p.id)).toEqual([
      'alexm',
      'alexr',
    ])
    expect(questions('alex was late', ['alexr'], team, USUAL_WORDS)).toEqual([])
    expect(read(session(), 'alex m and alex r stayed').people).toEqual(['alexm', 'alexr'])
    expect(questions('alex m and alex r stayed', [], team, USUAL_WORDS)).toEqual([])
  })

  it('never changes a tag already there, or brings back one taken off', () => {
    const coached = session({ body: 'Lee was late', people: ['lee'], kind: 'coaching' })
    expect(read(coached, 'Lee was late, great recovery').kind).toBe('coaching')
    const bare = session({ body: 'Lee was late' })
    expect(read(bare, 'Lee was late again')).toMatchObject({ people: [], kind: null })
    expect(read(bare, 'Lee was late, train Sam')).toMatchObject({
      people: ['sam'],
      kind: 'training',
    })
  })

  it('lets a person go when their name is rubbed out, but not one picked by hand', () => {
    const s = session({ body: 'great job ren', people: ['ren', 'moe'], kind: 'recognition' })
    expect(read(s, 'great job sam').people).toEqual(['moe', 'sam'])
  })

  it('follows what was tapped', () => {
    const s = session({}, { removed: ['sam'], added: ['lee'], picks: { kind: null, isTask: true } })
    expect(read(s, 'great job sam')).toEqual({
      people: ['lee'],
      kind: null,
      isTask: true,
      pinned: false,
    })
  })

  it('reads a checkbox from the task words', () => {
    expect(read(session(), 'todo count totes').isTask).toBe(true)
    expect(read(session(), 'to-do count totes').isTask).toBe(true)
  })
})

describe('keywords', () => {
  it('matches whole words and phrases, however hyphenated', () => {
    for (const text of ['Shout out to Ren', 'shout-out', 'shoutout'])
      expect(hasWord(text, ['shout out'])).toBe(true)
    expect(hasWord('that was a-mazing', ['amazing'])).toBe(false)
    expect(hasWord('translate this', ['late'])).toBe(false)
    expect(hasWord('anything', [])).toBe(false)
    expect(hasWord('a+ effort', ['a+'])).toBe(true)
  })

  it('uses the saved words, and the usual ones where nothing is saved', () => {
    const words = resolveWords({ recognition: ['  Clutch ', 'clutch', 7], task: [] })
    expect(words.recognition).toEqual(['clutch'])
    expect(words.task).toEqual([])
    expect(words.coaching).toEqual(USUAL_WORDS.coaching)
    expect(resolveWords('nonsense')).toEqual(USUAL_WORDS)
  })
})

describe('order and indenting', () => {
  it('finds a place between two lines, or says there is none', () => {
    expect(positionBetween(10, 20, 0)).toBe(15)
    expect(positionBetween(10, 11, 0)).toBeNull()
    expect(positionBetween(undefined, undefined, 5)).toBe(5000)
    expect(positionBetween(9000, undefined, 5)).toBe(10_000)
    expect(positionBetween(undefined, 2_000_000, 5)).toBe(1_000_000)
  })

  const lines = [{ depth: 0 }, { depth: 0 }, { depth: 1 }, { depth: 2 }, { depth: 0 }]

  it('moves a line with everything under it', () => {
    expect(withChildren(lines, 1)).toEqual(lines.slice(1, 4))
  })

  it('goes one deeper than the line above, and three at most', () => {
    expect(canIndent(lines, 0, 1)).toBe(false)
    expect(canIndent(lines, 1, 1)).toBe(true)
    expect(canIndent(lines, 3, 1)).toBe(false)
    expect(canIndent([{ depth: 3 }, { depth: 3 }], 1, 1)).toBe(false)
    expect(canIndent(lines, 0, -1)).toBe(false)
    expect(canIndent(lines, 3, -1)).toBe(true)
  })
})
