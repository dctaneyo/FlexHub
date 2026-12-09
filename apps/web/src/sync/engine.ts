import {
  type Change,
  type ClientMessage,
  deviceId,
  HlcClock,
  MAX_MUTATIONS_PER_MESSAGE,
  type Mutation,
  mergeMutation,
  mergeStates,
  newestClock,
  parseServerMessage,
  type RowState,
  type ServerMessage,
  stateOf,
  TABLE_NAMES,
  type TableName,
  uuidv7,
} from '@flexhub/shared'
import type { LocalDb, StoredRow } from './db'

export interface SyncEngineOptions {
  db: LocalDb
  /** Sends text to the server. False when there is no live connection. */
  send: (data: string) => boolean
  now?: () => number
}
type Listener = (tables: ReadonlySet<TableName>) => void

/**
 * Local-first sync. Every write lands on this device first and joins a queue (the outbox). When a
 * connection exists the queue is sent; the server merges it and tells every device what changed.
 * Nothing here waits for the network, so the app behaves the same offline.
 */
export class SyncEngine {
  private clock!: HlcClock
  private cursor = 0
  private pendingCount = 0
  private catchingUp = false
  private readonly inFlight = new Set<string>()
  private readonly listeners = new Set<Listener>()
  private readonly pendingListeners = new Set<() => void>()
  private queue: Promise<unknown> = Promise.resolve()
  private readonly db: LocalDb
  private readonly send: (data: string) => boolean
  private readonly now: () => number

  private constructor(options: SyncEngineOptions) {
    this.db = options.db
    this.send = options.send
    this.now = options.now ?? Date.now
  }

  static async open(options: SyncEngineOptions): Promise<SyncEngine> {
    const engine = new SyncEngine(options)
    const { db } = options
    const meta = async <T>(key: string) => (await db.meta.get(key))?.value as T | undefined
    let node = await meta<string>('node')
    if (!node) {
      node = deviceId()
      await db.meta.put({ key: 'node', value: node })
    }
    engine.clock = new HlcClock({ node, now: engine.now, last: await meta<string>('clock') })
    engine.cursor = (await meta<number>('cursor')) ?? 0
    engine.pendingCount = await db.outbox.count()
    return engine
  }

  /** How many local writes the server has not confirmed. */
  getPending = (): number => this.pendingCount
  subscribePending = (listener: () => void): (() => void) => {
    this.pendingListeners.add(listener)
    return () => this.pendingListeners.delete(listener)
  }
  /** Called with the names of the tables that changed, whether by this device or another. */
  subscribe(listener: Listener): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }
  /** Resolves when every queued step has finished. For tests. */
  idle(): Promise<unknown> {
    return this.queue
  }

  async rows(table: TableName): Promise<StoredRow[]> {
    return (await this.db.rows.where('table').equals(table).toArray()).filter(
      (row) => row.fields.deletedAt == null,
    )
  }
  /** Every row of a table, including ones that were deleted. For asking whether something ever existed. */
  async everRows(table: TableName): Promise<StoredRow[]> {
    return this.db.rows.where('table').equals(table).toArray()
  }
  async row(table: TableName, id: string): Promise<StoredRow | undefined> {
    const row = await this.db.rows.get([table, id])
    return row && row.fields.deletedAt == null ? row : undefined
  }

  /** Makes a new row and returns its id. */
  async create(table: TableName, fields: Record<string, unknown>): Promise<string> {
    const id = uuidv7(this.now())
    await this.write(table, id, { ...fields, deletedAt: null })
    return id
  }
  /** Changes some fields of a row. Other fields, and other devices' edits to them, are untouched. */
  async update(table: TableName, id: string, fields: Record<string, unknown>): Promise<void> {
    await this.write(table, id, fields)
  }
  /** Marks a row deleted. Other devices drop it too. */
  async remove(table: TableName, id: string): Promise<void> {
    await this.write(table, id, (clock) => ({ deletedAt: clock }))
  }

  /**
   * Removes everything stored on this device: rows, unsent writes and the catch-up position. Used
   * when signing out, so the next person to sign in does not see this account's data. The device's
   * own id and clock are kept so its timestamps never go backwards.
   */
  wipe(): Promise<void> {
    return this.enqueue(async () => {
      await this.db.transaction('rw', this.db.rows, this.db.outbox, this.db.meta, async () => {
        await this.db.rows.clear()
        await this.db.outbox.clear()
        await this.db.meta.delete('cursor')
      })
      this.cursor = 0
      this.pendingCount = 0
      this.catchingUp = false
      this.inFlight.clear()
      this.notify(new Set(TABLE_NAMES))
    })
  }

  private write(
    table: TableName,
    rowId: string,
    fields: Record<string, unknown> | ((clock: string) => Record<string, unknown>),
  ): Promise<void> {
    return this.enqueue(async () => {
      await this.db.transaction('rw', this.db.rows, this.db.outbox, this.db.meta, async () => {
        const clock = this.clock.next()
        const mutation: Mutation = {
          id: uuidv7(this.now()),
          table,
          rowId,
          fields: typeof fields === 'function' ? fields(clock) : fields,
          clock,
        }
        const current = await this.db.rows.get([table, rowId])
        const { state } = mergeMutation(current, mutation)
        await this.db.rows.put({ table, id: rowId, ...state })
        await this.db.outbox.add({ mutation })
        await this.db.meta.put({ key: 'clock', value: clock })
      })
      this.pendingCount = await this.db.outbox.count()
      this.notify(new Set([table]))
      this.flush()
    })
  }

  /** The connection is up (again): send what is waiting and ask for what was missed. */
  onConnected(): Promise<void> {
    return this.enqueue(async () => {
      this.inFlight.clear()
      this.catchingUp = true
      const items = await this.unsent()
      this.sendMessage({ type: 'sync', since: this.cursor, mutations: items })
      this.markInFlight(items)
      await this.flushNow()
    })
  }

  onMessage(raw: string): Promise<void> {
    const message = parseServerMessage(raw)
    return this.enqueue(async () => {
      if (message) await this.handle(message)
    })
  }

  private async handle(message: ServerMessage) {
    if (message.type === 'ack') {
      const done = new Set([...message.applied, ...message.rejected])
      const keys = (await this.db.outbox.toArray())
        .filter((item) => done.has(item.mutation.id))
        .map((item) => item.n as number)
      await this.db.outbox.bulkDelete(keys)
      for (const id of done) this.inFlight.delete(id)
      this.pendingCount = await this.db.outbox.count()
      for (const listener of this.pendingListeners) listener()
      return
    }
    if (message.type !== 'changes') return
    await this.applyRemote(message.changes)
    if (message.live) {
      // While catching up, the cursor only moves with catch-up pages, so no page is skipped.
      if (!this.catchingUp) await this.moveCursor(Math.max(0, ...message.changes.map((c) => c.seq)))
      return
    }
    await this.moveCursor(message.upTo)
    if (message.more) this.sendMessage({ type: 'sync', since: this.cursor, mutations: [] })
    else this.catchingUp = false
  }

  private async applyRemote(changes: Change[]) {
    const touched = new Set<TableName>()
    await this.db.transaction('rw', this.db.rows, this.db.meta, async () => {
      for (const { table, row } of changes) {
        const incoming = stateOf(row)
        const newest = newestClock(incoming.clocks)
        if (newest) this.clock.observe(newest)
        const current = await this.db.rows.get([table, row.id])
        const merged = mergeStates(current as RowState | undefined, incoming)
        if (!merged.changed) continue
        await this.db.rows.put({ table, id: row.id, ...merged.state })
        touched.add(table)
      }
      await this.db.meta.put({ key: 'clock', value: this.clock.last() })
    })
    if (touched.size > 0) this.notify(touched)
  }

  private async moveCursor(to: number) {
    if (to <= this.cursor) return
    this.cursor = to
    await this.db.meta.put({ key: 'cursor', value: to })
  }

  private async unsent(): Promise<Mutation[]> {
    const items = await this.db.outbox.orderBy('n').toArray()
    return items
      .map((item) => item.mutation)
      .filter((m) => !this.inFlight.has(m.id))
      .slice(0, MAX_MUTATIONS_PER_MESSAGE)
  }
  private markInFlight(mutations: Mutation[]) {
    for (const m of mutations) this.inFlight.add(m.id)
  }
  private sendMessage(message: ClientMessage): boolean {
    return this.send(JSON.stringify(message))
  }
  private flush() {
    void this.enqueue(() => this.flushNow())
  }
  private async flushNow() {
    for (;;) {
      const batch = await this.unsent()
      if (batch.length === 0) return
      if (!this.sendMessage({ type: 'push', mutations: batch })) return
      this.markInFlight(batch)
    }
  }

  private notify(tables: ReadonlySet<TableName>) {
    for (const listener of this.listeners) listener(tables)
    for (const listener of this.pendingListeners) listener()
  }
  private enqueue<T>(step: () => Promise<T>): Promise<T> {
    const result = this.queue.then(step)
    this.queue = result.catch(() => {})
    return result
  }
}
