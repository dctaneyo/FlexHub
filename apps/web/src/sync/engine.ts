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
import type { LocalDb, OutboxItem, StoredRow } from './db'

export interface SyncEngineOptions {
  db: LocalDb
  /** Sends text to the server. False when there is no live connection. */
  send: (data: string) => boolean
  now?: () => number
}
type Listener = (tables: ReadonlySet<TableName>) => void

/** A row as it is kept on the device, with the day lifted out of its fields so it can be indexed. */
function stored(table: TableName, id: string, state: RowState): StoredRow {
  const day = state.fields.dayId
  return typeof day === 'string' ? { table, id, day, ...state } : { table, id, ...state }
}

/** How many times a failing write is sent again before it waits for the next connection. */
const MAX_ATTEMPTS = 5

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
  private synced = false
  private readonly inFlight = new Set<string>()
  private retryTimer: ReturnType<typeof setTimeout> | undefined
  private backoff = 0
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
    engine.synced = engine.cursor > 0 || (await meta<boolean>('synced')) === true
    engine.pendingCount = await db.outbox.count()
    return engine
  }

  /** True from connecting until the device has everything the server had. */
  isCatchingUp = (): boolean => this.catchingUp
  /** Whether this device has ever had everything from the server. False on a new device. */
  hasSynced = (): boolean => this.synced
  /** Rows received during this catch-up, to show progress. */
  received = 0
  private readonly syncListeners = new Set<() => void>()
  subscribeSync = (listener: () => void): (() => void) => {
    this.syncListeners.add(listener)
    return () => this.syncListeners.delete(listener)
  }
  private syncChanged() {
    for (const listener of this.syncListeners) listener()
  }
  /** How many local writes the server has not confirmed. */
  getPending = (): number => this.pendingCount
  /** What is waiting to be sent, counted by kind of row: 3 breaks and meals, 1 note. */
  async pendingByTable(): Promise<Partial<Record<TableName, number>>> {
    const out: Partial<Record<TableName, number>> = {}
    await this.db.outbox.each((item) => {
      const table = item.mutation.table
      out[table] = (out[table] ?? 0) + 1
    })
    return out
  }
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

  /**
   * One day's rows of a table, read from the index rather than by reading the table and filtering.
   * Use this for everything that belongs to a day; `rows` is for the tables that do not.
   */
  async rowsForDay(table: TableName, day: string): Promise<StoredRow[]> {
    return (await this.db.rows.where('[table+day]').equals([table, day]).toArray()).filter(
      (row) => row.fields.deletedAt == null,
    )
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
  /**
   * Many changes in one step: saved together, announced once and sent together. Use for anything
   * that writes more than a few rows, such as an import or a rebuild, which would otherwise make
   * every screen read its tables again after each one.
   */
  async writeMany(
    changes: ReadonlyArray<{
      table: TableName
      id: string
      fields: Record<string, unknown>
      /** Mark the row deleted instead. */
      remove?: boolean
    }>,
  ): Promise<void> {
    if (changes.length === 0) return
    return this.enqueue(async () => {
      const touched = new Set<TableName>()
      await this.db.transaction('rw', this.db.rows, this.db.outbox, this.db.meta, async () => {
        const keys = changes.map((c) => [c.table, c.id] as [string, string])
        const found = await this.db.rows.bulkGet(keys)
        const current = new Map<string, RowState | undefined>()
        changes.forEach((c, i) => {
          const key = `${c.table}:${c.id}`
          if (!current.has(key)) current.set(key, found[i])
        })
        const mutations: Mutation[] = []
        let clock = ''
        for (const c of changes) {
          clock = this.clock.next()
          const mutation: Mutation = {
            id: uuidv7(this.now()),
            table: c.table,
            rowId: c.id,
            fields: c.remove ? { deletedAt: clock } : c.fields,
            clock,
          }
          const key = `${c.table}:${c.id}`
          current.set(key, mergeMutation(current.get(key), mutation).state)
          mutations.push(mutation)
          touched.add(c.table)
        }
        await this.db.rows.bulkPut(
          [...current.entries()].map(([key, state]) => {
            const at = key.indexOf(':')
            return stored(key.slice(0, at) as TableName, key.slice(at + 1), state as RowState)
          }),
        )
        await this.db.outbox.bulkAdd(mutations.map((mutation) => ({ mutation })))
        await this.db.meta.put({ key: 'clock', value: clock })
      })
      this.pendingCount = await this.db.outbox.count()
      this.notify(touched)
      await this.flushNow()
    })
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
        await this.db.meta.delete('synced')
      })
      this.cursor = 0
      this.synced = false
      this.pendingCount = 0
      this.catchingUp = false
      this.inFlight.clear()
      clearTimeout(this.retryTimer)
      this.retryTimer = undefined
      this.backoff = 0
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
        await this.db.rows.put(stored(table, rowId, state))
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
      clearTimeout(this.retryTimer)
      this.retryTimer = undefined
      this.backoff = 0
      await this.db.outbox.toCollection().modify((item) => {
        item.attempts = 0
      })
      this.catchingUp = true
      this.received = 0
      this.syncChanged()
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
      // Taken, or refused for good: either way the device is finished with it. One that merely
      // failed stays in the queue to go again, so a passing problem never loses a person's work.
      const done = new Set([...message.applied, ...message.rejected])
      const failed = new Set(message.failed)
      // Confirmed writes are the oldest ones, so the search stops once it has found them all.
      const keys: number[] = []
      const again: OutboxItem[] = []
      await this.db.outbox
        .orderBy('n')
        .until(() => keys.length + again.length >= done.size + failed.size)
        .each((item) => {
          if (done.has(item.mutation.id)) keys.push(item.n as number)
          else if (failed.has(item.mutation.id)) again.push(item)
        })
      await this.db.outbox.bulkDelete(keys)
      if (again.length > 0) {
        await this.db.outbox.bulkPut(
          again.map((item) => ({ ...item, attempts: (item.attempts ?? 0) + 1 })),
        )
        this.retryLater()
      } else if (failed.size === 0) {
        this.backoff = 0
      }
      for (const id of done) this.inFlight.delete(id)
      for (const id of failed) this.inFlight.delete(id)
      this.pendingCount = await this.db.outbox.count()
      for (const listener of this.pendingListeners) listener()
      return
    }
    if (message.type !== 'changes') return
    await this.applyRemote(message.changes)
    if (!message.live) {
      this.received += message.changes.length
      this.syncChanged()
    }
    if (message.live) {
      // While catching up, the cursor only moves with catch-up pages, so no page is skipped.
      if (!this.catchingUp) await this.moveCursor(Math.max(0, ...message.changes.map((c) => c.seq)))
      return
    }
    await this.moveCursor(message.upTo)
    if (message.more) this.sendMessage({ type: 'sync', since: this.cursor, mutations: [] })
    else {
      this.catchingUp = false
      if (!this.synced) {
        this.synced = true
        await this.db.meta.put({ key: 'synced', value: true })
      }
      this.syncChanged()
    }
  }

  private async applyRemote(changes: Change[]) {
    const touched = new Set<TableName>()
    await this.db.transaction('rw', this.db.rows, this.db.meta, async () => {
      // Read and write the whole page at once: a first catch-up is thousands of rows.
      const found = await this.db.rows.bulkGet(changes.map((c) => [c.table, c.row.id]))
      const latest = new Map<string, StoredRow>()
      changes.forEach(({ table, row }, i) => {
        const incoming = stateOf(row)
        const newest = newestClock(incoming.clocks)
        if (newest) this.clock.observe(newest)
        const key = `${table}:${row.id}`
        const current = latest.get(key) ?? found[i]
        const merged = mergeStates(current as RowState | undefined, incoming)
        if (!merged.changed) return
        latest.set(key, stored(table, row.id, merged.state))
        touched.add(table)
      })
      if (latest.size > 0) await this.db.rows.bulkPut([...latest.values()])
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
    // Only as many as one message takes, not the whole queue, so a long queue stays quick.
    const items = await this.db.outbox
      .orderBy('n')
      .filter((item) => !this.inFlight.has(item.mutation.id) && (item.attempts ?? 0) < MAX_ATTEMPTS)
      .limit(MAX_MUTATIONS_PER_MESSAGE)
      .toArray()
    return items.map((item) => item.mutation)
  }
  /**
   * Sends the queue again after a pause that grows with each round, so a server having a bad
   * minute is not hammered. A write that has failed MAX_ATTEMPTS times stops being retried and
   * waits in the queue for the next connection, where it is counted as still waiting to send.
   */
  private retryLater() {
    if (this.retryTimer !== undefined) return
    const delay = Math.min(30_000, 1000 * 2 ** this.backoff)
    this.backoff++
    this.retryTimer = setTimeout(() => {
      this.retryTimer = undefined
      this.flush()
    }, delay)
  }

  /** Writes the server has failed to take enough times that they are no longer being sent. */
  async stuckCount(): Promise<number> {
    return this.db.outbox.filter((item) => (item.attempts ?? 0) >= MAX_ATTEMPTS).count()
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
