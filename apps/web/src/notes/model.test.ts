import { describe, expect, it } from 'vitest'
import { type Note, notesForDay, readNotes } from './model'

let n = 0
const note = (extra: Partial<Note> & { date: string }): Note => ({
  id: `n${++n}`,
  dayId: `day-${extra.date}`,
  body: 'x',
  kind: null,
  personId: null,
  pinned: false,
  isTask: false,
  doneAt: null,
  createdAt: n,
  ...extra,
})

describe('notesForDay', () => {
  const dec1 = '2026-12-01'
  const dec3 = '2026-12-03'
  it('shows what was written on the day, newest first', () => {
    const a = note({ date: dec3, createdAt: 1 })
    const b = note({ date: dec3, createdAt: 2 })
    expect(notesForDay([a, b], 'day-2026-12-03', dec3).today).toEqual([b, a])
  })
  it('carries pinned notes and open tasks forward, but not plain notes or finished tasks', () => {
    const pinned = note({ date: dec1, pinned: true })
    const open = note({ date: dec1, isTask: true })
    const done = note({ date: dec1, isTask: true, doneAt: 5 })
    const plain = note({ date: dec1 })
    const { carried } = notesForDay([pinned, open, done, plain], 'day-2026-12-03', dec3)
    expect(carried.map((c) => c.id).sort()).toEqual([pinned.id, open.id].sort())
  })
  it('puts pinned first, then the oldest open task', () => {
    const newer = note({ date: dec1, isTask: true, createdAt: 50 })
    const older = note({ date: dec1, isTask: true, createdAt: 10 })
    const pin = note({ date: dec1, pinned: true, createdAt: 99 })
    expect(notesForDay([newer, older, pin], 'day-2026-12-03', dec3).carried).toEqual([
      pin,
      older,
      newer,
    ])
  })
  it('never carries a note backward or into its own day, and ignores unknown days', () => {
    const later = note({ date: '2026-12-05', pinned: true })
    const same = note({ date: dec3, pinned: true })
    const unknown = { ...note({ date: dec1, pinned: true }), date: null }
    const { carried } = notesForDay([later, same, unknown], 'day-2026-12-03', dec3)
    expect(carried).toEqual([])
  })
  it('is empty before the day is known', () => {
    expect(notesForDay([note({ date: dec1, pinned: true })], null, dec3)).toEqual({
      carried: [],
      today: [],
    })
  })
})

describe('readNotes', () => {
  it('reads rows and looks up the date of each note’s day', () => {
    const row = (table: 'notes' | 'days', id: string, fields: Record<string, unknown>) => ({
      table,
      id,
      fields,
      clocks: {},
    })
    const out = readNotes(
      [
        row('notes', 'a', {
          dayId: 'd1',
          body: 'Hi',
          kind: 'coaching',
          pinned: true,
          isTask: true,
          doneAt: null,
          createdAt: 7,
        }),
      ],
      [row('days', 'd1', { date: '2026-12-01' })],
    )
    expect(out).toEqual([
      {
        id: 'a',
        dayId: 'd1',
        date: '2026-12-01',
        body: 'Hi',
        kind: 'coaching',
        personId: null,
        pinned: true,
        isTask: true,
        doneAt: null,
        createdAt: 7,
      },
    ])
  })
})
