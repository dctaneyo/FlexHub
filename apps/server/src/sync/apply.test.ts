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
