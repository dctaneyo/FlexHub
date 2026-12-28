import { describe, expect, it } from 'vitest'
import { waitingWords } from './waiting'

describe('waitingWords', () => {
  it('names each kind of change in plain words, most first', () => {
    expect(waitingWords({ notes: 1, scheduleEntries: 3, dayTms: 0 })).toEqual([
      '3 breaks and meals',
      '1 note',
    ])
    expect(waitingWords({ people: 1, batchEvents: 2 })).toEqual(['2 batch timers', '1 team member'])
    expect(waitingWords({})).toEqual([])
  })
})
