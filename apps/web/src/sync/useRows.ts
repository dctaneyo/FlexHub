import type { TableName } from '@flexhub/shared'
import { useSyncExternalStore } from 'react'
import type { StoredRow } from './db'
import { openEngine } from './runtime'

interface Snapshot {
  rows: StoredRow[]
  ready: boolean
}
const EMPTY: Snapshot = { rows: [], ready: false }
/**
 * One copy of each table for the whole app. Every screen that shows a table reads this copy, and
 * it is read again once per burst of changes rather than once per screen per change: an import of
 * three hundred people is then a few reads, not thousands.
 */
class TableStore {
  /** Set for a store that holds one day, so it can be dropped when no screen wants that day. */
  readonly day?: string
  snapshot: Snapshot = EMPTY
  private readonly listeners = new Set<() => void>()
  private started = false
  private queued = false
  private loading = false
  private again = false
  constructor(
    private readonly table: TableName,
    day?: string,
  ) {
    this.day = day
  }
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    this.start()
    return () => {
      this.listeners.delete(listener)
      // A day nobody is looking at is dropped, so browsing a month does not pile up copies.
      if (this.day !== undefined && this.listeners.size === 0)
        stores.delete(keyOf(this.table, this.day))
    }
  }
  get = (): Snapshot => this.snapshot
  private start() {
    if (this.started) return
    this.started = true
    void openEngine().then((engine) => {
      // No local storage in this browser: nothing will ever load, so stop waiting.
      if (!engine) return this.set({ rows: [], ready: true })
      engine.subscribe((changed) => {
        if (changed.has(this.table)) this.schedule()
      })
      void this.load()
    })
  }
  /**
   * Changes come in bursts, so they are gathered and read once: every change announced before the
   * read starts is in it, and anything announced during a read makes one more read after it. Not
   * a timer, so it keeps working when a page holds its clock still.
   */
  private schedule() {
    if (this.queued) return
    this.queued = true
    queueMicrotask(() => {
      this.queued = false
      void this.load()
    })
  }
  private async load() {
    if (this.loading) {
      this.again = true
      return
    }
    this.loading = true
    try {
      const engine = await openEngine()
      if (engine)
        this.set({
          rows:
            this.day === undefined
              ? await engine.rows(this.table)
              : await engine.rowsForDay(this.table, this.day),
          ready: true,
        })
    } finally {
      this.loading = false
      if (this.again) {
        this.again = false
        this.schedule()
      }
    }
  }
  private set(next: Snapshot) {
    this.snapshot = next
    for (const listener of this.listeners) listener()
  }
}
/** Stands in for a store while there is no day to read. */
const NOTHING = { subscribe: () => () => {}, get: () => EMPTY }

const stores = new Map<string, TableStore>()
const keyOf = (table: TableName, day?: string) => (day === undefined ? table : `${table}:${day}`)
const storeOf = (table: TableName, day?: string) => {
  const key = keyOf(table, day)
  let store = stores.get(key)
  if (!store) {
    store = new TableStore(table, day)
    stores.set(key, store)
  }
  return store
}
/** The live rows of one table (deleted ones left out). Updates when this or another device edits. */
export function useRows(table: TableName): { rows: StoredRow[]; ready: boolean } {
  const store = storeOf(table)
  return useSyncExternalStore(store.subscribe, store.get, () => EMPTY)
}

/**
 * One day's rows of a table, read from the day index. Use this wherever a screen shows a single
 * day: it reads only that day, so the app stays as quick with a year of history as with a week.
 * With no day yet (the id is still being worked out) it holds nothing and is not ready.
 */
export function useDayRows(
  table: TableName,
  day: string | null,
): { rows: StoredRow[]; ready: boolean } {
  // With no day, nothing is read at all: subscribing to the table itself would load every row,
  // which is the very thing this avoids.
  const store = day === null ? NOTHING : storeOf(table, day)
  return useSyncExternalStore(store.subscribe, store.get, () => EMPTY)
}
