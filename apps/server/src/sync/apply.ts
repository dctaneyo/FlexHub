import {
  type Change,
  type Mutation,
  mergeMutation,
  type RowState,
  TABLE_NAMES,
  type TableName,
} from '@flexhub/shared'
import { and, asc, eq, gt, inArray, lte, sql } from 'drizzle-orm'
import type { PgTable } from 'drizzle-orm/pg-core'
import type { Db } from '../db/types'
import { syncedKeys, tableFor, toWire, validFields } from './tables'

// The table objects are chosen at run time, so their column types cannot be known statically.
// biome-ignore lint/suspicious/noExplicitAny: dynamic table
type Loose = any
const t = (name: TableName) => tableFor(name) as Loose as PgTable & Record<string, Loose>

export interface ApplyResult {
  applied: string[]
  rejected: string[]
  /** The final state of every row that changed, with its position in the change sequence. */
  changes: Change[]
}

function stateOf(name: TableName, row: Record<string, unknown>): RowState {
  const fields: Record<string, unknown> = {}
  for (const key of syncedKeys(name)) if (key !== 'id') fields[key] = row[key]
  return { fields, clocks: (row.clocks as Record<string, string>) ?? {} }
}

/**
 * Takes a batch of writes from one account. A write is "applied" when the server has dealt with
 * it, even if a newer write already beat it; "rejected" means it is malformed and can never be
 * applied, so the device should drop it. Repeating a write changes nothing.
 */
export async function applyMutations(
  db: Db,
  userId: string,
  mutations: Mutation[],
): Promise<ApplyResult> {
  const applied: string[] = []
  const rejected: string[] = []
  const touched = new Map<TableName, Set<string>>()

  await db.transaction(async (tx) => {
    // One account's writes go through one at a time, so sequence numbers reach devices in order.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${userId}))`)
    for (const m of mutations) {
      if (!validFields(m.table, m.fields)) {
        rejected.push(m.id)
        continue
      }
      const table = t(m.table)
      try {
        // A savepoint, so one failing write (for example a duplicate date) leaves the rest intact.
        const changed = await tx.transaction(async (inner) => {
          const [row] = (await inner.select().from(table).where(eq(table.id, m.rowId))) as Record<
            string,
            unknown
          >[]
          if (row && row.userId !== userId) throw new Error('row belongs to another account')
          const before = row ? stateOf(m.table, row) : undefined
          const merged = mergeMutation(before, m)
          if (!merged.changed) return false
          const set: Record<string, unknown> = {}
          for (const key of Object.keys(m.fields))
            if (merged.state.clocks[key] === m.clock && before?.clocks[key] !== m.clock)
              set[key] = merged.state.fields[key]
          if (row) {
            if (Object.keys(set).length === 0) return false
            await inner
              .update(table)
              .set({ ...set, clocks: merged.state.clocks, seq: sql`nextval('sync_seq')` })
              .where(eq(table.id, m.rowId))
          } else {
            await inner
              .insert(table)
              .values({ ...set, id: m.rowId, userId, clocks: merged.state.clocks })
          }
          return true
        })
        applied.push(m.id)
        if (changed) {
          const ids = touched.get(m.table) ?? new Set<string>()
          ids.add(m.rowId)
          touched.set(m.table, ids)
        }
      } catch {
        rejected.push(m.id)
      }
    }
  })

  const changes: Change[] = []
  for (const [name, ids] of touched) {
    const table = t(name)
    const rows = (await db
      .select()
      .from(table)
      .where(and(eq(table.userId, userId), inArray(table.id, [...ids])))) as Record<
      string,
      unknown
    >[]
    for (const row of rows)
      changes.push({ seq: row.seq as number, table: name, row: toWire(name, row) })
  }
  changes.sort((a, b) => a.seq - b.seq)
  return { applied, rejected, changes }
}

/**
 * Everything that changed for this account after `since`, oldest first, at most `limit` rows. The
 * page's last sequence number is found from the numbers alone, then only the rows on the page are
 * read, so a new device catching up reads each row once.
 */
export async function changesSince(
  db: Db,
  userId: string,
  since: number,
  limit = 2000,
): Promise<{ changes: Change[]; upTo: number; more: boolean }> {
  const seqs: number[] = []
  for (const name of TABLE_NAMES) {
    const table = t(name)
    const found = (await db
      .select({ seq: table.seq })
      .from(table)
      .where(and(eq(table.userId, userId), gt(table.seq, since)))
      .orderBy(asc(table.seq))
      .limit(limit + 1)) as Array<{ seq: number }>
    for (const r of found) seqs.push(r.seq)
  }
  if (seqs.length === 0) return { changes: [], upTo: since, more: false }
  seqs.sort((a, b) => a - b)
  const more = seqs.length > limit
  const upTo = more ? (seqs[limit - 1] as number) : (seqs.at(-1) as number)
  const changes: Change[] = []
  for (const name of TABLE_NAMES) {
    const table = t(name)
    const rows = (await db
      .select()
      .from(table)
      .where(and(eq(table.userId, userId), gt(table.seq, since), lte(table.seq, upTo)))) as Record<
      string,
      unknown
    >[]
    for (const row of rows)
      changes.push({ seq: row.seq as number, table: name, row: toWire(name, row) })
  }
  changes.sort((a, b) => a.seq - b.seq)
  return { changes, upTo, more }
}
