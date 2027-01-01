import { HlcClock, type Mutation, uuidv7 } from '@flexhub/shared'
import { beforeAll, describe, expect, it } from 'vitest'
import { users } from '../db/schema'
import type { Db } from '../db/types'
import { memoryDb } from '../test-helpers'
import { applyMutations, changesSince } from './apply'

let db: Db
let userId: string
const clock = new HlcClock({ node: 'test', now: () => Date.UTC(2026, 0, 1) })
const write = (table: Mutation['table'], fields: Record<string, unknown>): Mutation => ({
  id: uuidv7(),
  table,
  rowId: uuidv7(),
  fields,
  clock: clock.next(),
})
beforeAll(async () => {
  db = await memoryDb()
  const [user] = await db.insert(users).values({ pinHash: 'x' }).returning()
  userId = (user as { id: string }).id
  // Rows in two tables, written in turns, so pages have to be cut across tables.
  const mutations: Mutation[] = []
  for (let i = 0; i < 25; i++) {
    mutations.push(write('people', { gridName: `P${i}` }))
    mutations.push(write('days', { date: `2026-01-${String(i + 1).padStart(2, '0')}` }))
  }
  await applyMutations(db, userId, mutations)
})

describe('changesSince', () => {
  it('pages through everything once, in order, with no row skipped or repeated', async () => {
    const seen: number[] = []
    let since = 0
    let pages = 0
    for (;;) {
      const page = await changesSince(db, userId, since, 7)
      pages++
      expect(page.changes.length).toBeLessThanOrEqual(7)
      for (const c of page.changes) seen.push(c.seq)
      since = page.upTo
      if (!page.more) break
    }
    expect(seen).toHaveLength(50)
    expect(new Set(seen).size).toBe(50)
    expect([...seen].sort((a, b) => a - b)).toEqual(seen)
    expect(pages).toBe(8)
  })
  it('returns nothing, and the same place, when there is nothing new', async () => {
    const all = await changesSince(db, userId, 0)
    expect(all.changes).toHaveLength(50)
    expect(all.more).toBe(false)
    const none = await changesSince(db, userId, all.upTo)
    expect(none).toEqual({ changes: [], upTo: all.upTo, more: false })
  })
})
describe('applyMutations in one go', () => {
  it('writes a whole batch, merging two writes to one row, and repeating it changes nothing', async () => {
    const person = write('people', { gridName: 'Batch, Ann' })
    const later = { ...write('people', { preferredName: 'Annie' }), rowId: person.rowId }
    const first = await applyMutations(db, userId, [person, later])
    expect(first.applied).toEqual([person.id, later.id])
    const row = first.changes.find((c) => c.row.id === person.rowId)?.row as Record<string, unknown>
    expect(row).toMatchObject({ gridName: 'Batch, Ann', preferredName: 'Annie' })
    const again = await applyMutations(db, userId, [person, later])
    expect(again.applied).toHaveLength(2)
    expect(again.changes).toEqual([])
  })
  it('falls back to one at a time when a write in the batch fails, so only that one is refused', async () => {
    const date = '2026-03-03'
    const a = write('days', { date })
    const b = write('days', { date })
    const ok = write('people', { gridName: 'Fine, Bo' })
    const out = await applyMutations(db, userId, [a, b, ok])
    expect(out.applied).toContain(a.id)
    expect(out.applied).toContain(ok.id)
    expect(out.rejected).toEqual([b.id])
    // A broken constraint will break again however often it is sent, so it is refused for good
    // rather than left for the device to retry.
    expect(out.failed).toEqual([])
  })
  it('refuses a write the database will never take, and keeps malformed apart from it', async () => {
    const shape = { ...write('people', { gridName: 7 }), id: 'malformed' }
    const first = write('people', { gridName: 'Twin, Ann', employeeId: '4242' })
    const clash = write('people', { gridName: 'Twin, Bob', employeeId: '4242' })
    const out = await applyMutations(db, userId, [shape, first, clash])
    expect(out.applied).toEqual([first.id])
    // Both can never work: the first is the wrong shape, the second collides on the employee ID.
    expect(out.rejected.sort()).toEqual([clash.id, shape.id].sort())
    expect(out.failed).toEqual([])
  })
})
