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
  /** Malformed or not this account's: no retry can ever make these work. */
  rejected: string[]
  /** Hit something passing, such as a lost connection: the device should send these again. */
  failed: string[]
  /** The final state of every row that changed, with its position in the change sequence. */
  changes: Change[]
}

/**
 * Whether a write will fail again however many times it is sent. Postgres class 22 is bad data and
 * class 23 a broken constraint: both are the write's own fault. Anything else, including an error
 * with no code at all, is treated as passing, because dropping a person's work is the worse mistake.
 */
function permanent(error: unknown): boolean {
  // The driver's error is wrapped by the query builder, so the code can be a few causes down.
  for (let e: unknown = error, depth = 0; e != null && depth < 6; depth++) {
    const code = (e as { code?: unknown }).code
    if (typeof code === 'string' && /^\d{5}$/.test(code))
      return code.startsWith('22') || code.startsWith('23')
    e = (e as { cause?: unknown }).cause
  }
  return false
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
  const failed: string[] = []
  const touched = new Map<TableName, Set<string>>()

  await db.transaction(async (tx) => {
    // One account's writes go through one at a time, so sequence numbers reach devices in order.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${userId}))`)
    const valid = mutations.filter((m) => {
      if (validFields(m.table, m.fields)) return true
      rejected.push(m.id)
      return false
    })
    // The quick way: every row the batch touches read at once, merged here, and written back in
    // one statement per table. If any of it fails (for example a duplicate date), the batch goes
    // the careful way instead, one write at a time, so one bad write leaves the rest intact.
    try {
      await tx.transaction(async (inner) => {
        const fast = await applyTogether(inner, userId, valid)
        applied.push(...fast.applied)
        rejected.push(...fast.rejected)
        for (const [name, ids] of fast.touched) touched.set(name, ids)
      })
      return
    } catch (error) {
      // The batch could not go in together. Sort the writes out one at a time below, where each
      // failure is judged on its own.
      console.warn('sync: batch went the careful way:', (error as Error).message)
      applied.length = 0
      rejected.length = 0
      failed.length = 0
      rejected.push(...mutations.filter((m) => !valid.includes(m)).map((m) => m.id))
      touched.clear()
    }
    for (const m of valid) {
      const table = t(m.table)
      try {
        // A savepoint, so one failing write (for example a duplicate date) leaves the rest intact.
        const changed = await tx.transaction(async (inner) => {
          const [row] = (await inner
            .select()
            .from(table)
            .where(and(eq(table.id, m.rowId), eq(table.userId, userId)))) as Record<
            string,
            unknown
          >[]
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
              .where(and(eq(table.id, m.rowId), eq(table.userId, userId)))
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
      } catch (error) {
        // Judge this one write: refuse it for good, or ask the device to send it again.
        const forGood = permanent(error)
        ;(forGood ? rejected : failed).push(m.id)
        console.error(
          `sync: write ${forGood ? 'refused' : 'failed, will be sent again'}`,
          JSON.stringify({
            table: m.table,
            rowId: m.rowId,
            code: (error as { code?: string }).code ?? null,
            message: (error as Error).message,
          }),
        )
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
  return { applied, rejected, failed, changes }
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
/**
 * A whole batch in a few statements: read every row it touches, merge each write into them here in
 * order, then insert the new rows and update the changed ones, one statement per table each.
 * Throws if any statement fails, so the caller can go the careful way.
 */
async function applyTogether(
  tx: Loose,
  userId: string,
  mutations: Mutation[],
): Promise<{ applied: string[]; rejected: string[]; touched: Map<TableName, Set<string>> }> {
  const applied: string[] = []
  const rejected: string[] = []
  const touched = new Map<TableName, Set<string>>()
  const ids = new Map<TableName, Set<string>>()
  for (const m of mutations) {
    const set = ids.get(m.table) ?? new Set<string>()
    set.add(m.rowId)
    ids.set(m.table, set)
  }
  // What is there now, by table and row.
  const found = new Map<string, Record<string, unknown>>()
  for (const [name, rowIds] of ids) {
    const table = t(name)
    const rows = (await tx
      .select()
      .from(table)
      .where(and(eq(table.userId, userId), inArray(table.id, [...rowIds])))) as Record<
      string,
      unknown
    >[]
    for (const row of rows) found.set(`${name}:${row.id as string}`, row)
  }
  // Each write merged in the order it was sent, so two writes to one row come out as one.
  const state = new Map<string, { name: TableName; id: string; state: RowState; isNew: boolean }>()
  for (const m of mutations) {
    const key = `${m.table}:${m.rowId}`
    const row = found.get(key)
    if (row && row.userId !== userId) {
      rejected.push(m.id)
      continue
    }
    const current = state.get(key)
    const before = current?.state ?? (row ? stateOf(m.table, row) : undefined)
    const merged = mergeMutation(before, m)
    applied.push(m.id)
    if (!merged.changed) continue
    state.set(key, { name: m.table, id: m.rowId, state: merged.state, isNew: !row })
  }
  for (const [name] of ids) {
    const table = t(name)
    const mine = [...state.values()].filter((x) => x.name === name)
    if (mine.length === 0) continue
    const fresh = mine.filter((x) => x.isNew)
    const changed = mine.filter((x) => !x.isNew)
    if (fresh.length > 0)
      await tx.insert(table).values(
        fresh.map((x) => ({
          ...definedOnly(x.state.fields),
          id: x.id,
          userId,
          clocks: x.state.clocks,
        })),
      )
    if (changed.length > 0) {
      const keys = syncedKeys(name).filter((k) => k !== 'id')
      const set: Record<string, unknown> = { clocks: sql.raw('excluded."clocks"') }
      for (const k of keys) set[k] = sql.raw(`excluded."${table[k].name}"`)
      set.seq = sql`nextval('sync_seq')`
      await tx
        .insert(table)
        .values(
          changed.map((x) => {
            const row = found.get(`${name}:${x.id}`) as Record<string, unknown>
            return { ...row, ...x.state.fields, id: x.id, userId, clocks: x.state.clocks }
          }),
        )
        .onConflictDoUpdate({ target: table.id, set, setWhere: eq(table.userId, userId) })
    }
    touched.set(name, new Set(mine.map((x) => x.id)))
  }
  return { applied, rejected, touched }
}
/** Leaves out what the write did not set, so the table's defaults fill it in. */
const definedOnly = (fields: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined))
