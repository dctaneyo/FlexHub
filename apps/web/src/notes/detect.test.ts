import { describe, expect, it } from 'vitest'
import { atQuery, type Candidate, cleanBody, detectNote, suggest } from './detect'

const c = (
  id: string,
  label: string,
  last = '',
  tier: 0 | 1 | 2 = 0,
  names?: string[],
): Candidate => ({ id, label, last, tier, names: names ?? [label.split(' ')[0] as string] })

const team = [
  c('sam', 'Sam'),
  c('alexm', 'Alex M.', 'Moreno'),
  c('alexr', 'Alex R.', 'Reyes'),
  c('will', 'Will'),
  c('may', 'May'),
  c('jay', 'Jay', 'Diaz', 0, ['Jay', 'Jonathan']),
  c('lee-ours', 'Lee A.', 'Alba'),
  c('lee-other', 'Lee B.', 'Burns', 1),
  c('zed', 'Zed', 'Young', 2),
]
const who = (text: string) => {
  const d = detectNote(text, team)
  return { people: d.people.map((p) => p.id), unsure: d.unsure.map((p) => p.id) }
}

describe('who a note is about', () => {
  it('reads a name whatever its case, by preferred or first name', () => {
    expect(who('retrain sam on rts').people).toEqual(['sam'])
    expect(who('Jonathan covered the dock').people).toEqual(['jay'])
  })
  it('does not find a name inside another word', () => {
    expect(who('same samples').people).toEqual([])
  })
  it('asks between two with the same name, and a last name or initial settles it', () => {
    expect(who('great job alex').people).toEqual(['alexm', 'alexr'])
    expect(who('great job alex r').people).toEqual(['alexr'])
    expect(who('alex moreno was early').people).toEqual(['alexm'])
  })
  it('means ours before someone elsewhere with the same name', () => {
    expect(who('lee long batch').people).toEqual(['lee-ours'])
    expect(who('lee b long batch').people).toEqual(['lee-other'])
  })
  it('leaves everyday words alone', () => {
    expect(who('we will restock, it may rain')).toEqual({ people: [], unsure: [] })
  })
  it('asks about a name that could be the first word of a sentence', () => {
    expect(who('Will restock tomorrow')).toEqual({ people: [], unsure: ['will'] })
    expect(who('Count totes. May need help')).toEqual({ people: [], unsure: ['may'] })
    expect(who('Tell Will to restock').people).toEqual(['will'])
    expect(who('@will restock').people).toEqual(['will'])
  })
  it('finds someone not on today only when written with @', () => {
    expect(who('zed called').people).toEqual([])
    expect(who('@zed called').people).toEqual(['zed'])
  })
})

describe('what kind of note it is', () => {
  const kind = (text: string) => detectNote(text, []).kind
  it('reads praise, training and coaching', () => {
    expect(kind('Great job on the dock')).toBe('recognition')
    expect(kind('retrain on RTS scanning')).toBe('training')
    expect(kind('late back from break')).toBe('coaching')
  })
  it('stays general otherwise', () => {
    expect(kind('Count totes before close')).toBeNull()
    expect(kind('phone charger is missing')).toBeNull()
  })
  it('is a task only when it says so, not for an exclamation', () => {
    expect(detectNote('todo count totes', []).task).toBe(true)
    expect(detectNote('follow up with HR', []).task).toBe(true)
    expect(detectNote('Great job!', []).task).toBe(false)
    expect(detectNote('needs to do better', []).task).toBe(false)
  })
})

describe('the note that is kept', () => {
  it('drops the @ and a todo marker, and starts with a capital', () => {
    expect(cleanBody('todo: count totes')).toBe('Count totes')
    expect(cleanBody('count totes todo')).toBe('Count totes')
    expect(cleanBody('ask @sam about carts')).toBe('Ask sam about carts')
    expect(cleanBody('email me@target.com')).toBe('Email me@target.com')
    expect(cleanBody('todo')).toBe('')
  })
  it('offers names for what follows @', () => {
    expect(atQuery('ask @sa')).toBe('sa')
    expect(atQuery('me@tar')).toBeNull()
    expect(suggest('mo', team).map((p) => p.id)).toEqual(['alexm'])
  })
})
