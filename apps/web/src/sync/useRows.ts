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
  snapshot: Snapshot = EMPTY
  private readonly listeners = new Set<() => void>()
  private started = false
  private queued = false
  private loading = false
  private again = false
  constructor(private readonly table: TableName) {}
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    this.start()
    return () => this.listeners.delete(listener)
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
      if (engine) this.set({ rows: await engine.rows(this.table), ready: true })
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
const stores = new Map<TableName, TableStore>()
const storeOf = (table: TableName) => {
  let store = stores.get(table)
  if (!store) {
    store = new TableStore(table)
    stores.set(table, store)
  }
  return store
}
/** The live rows of one table (deleted ones left out). Updates when this or another device edits. */
export function useRows(table: TableName): { rows: StoredRow[]; ready: boolean } {
  const store = storeOf(table)
  return useSyncExternalStore(store.subscribe, store.get, () => EMPTY)
}
