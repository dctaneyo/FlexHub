import 'fake-indexeddb/auto'
import {
  type ClientMessage,
  mergeMutation,
  parseClientMessage,
  type RowState,
  type ServerMessage,
  type TableName,
  uuidv7,
  wireOf,
} from '@flexhub/shared'
import { beforeEach, describe, expect, it } from 'vitest'
import { LocalDb } from './db'
import { SyncEngine } from './engine'

/** A stand-in for the server that follows the same rules: merge per field, number each change. */
class FakeServer {
  rows = new Map<string, { table: TableName; state: RowState; seq: number }>()
  seq = 0
  devices = new Set<FakeDevice>()
  receive(from: FakeDevice, raw: string) {
    const message = parseClientMessage(raw) as ClientMessage
    if (message.type === 'ping') return
    const changes: Array<{ seq: number; table: TableName; row: ReturnType<typeof wireOf> }> = []
    for (const m of message.mutations) {
      const key = `${m.table}:${m.rowId}`
      const existing = this.rows.get(key)
      const merged = mergeMutation(existing?.state, m)
      if (merged.changed) {
        const entry = { table: m.table, state: merged.state, seq: ++this.seq }
        this.rows.set(key, entry)
        changes.push({ seq: entry.seq, table: m.table, row: wireOf(m.rowId, entry.state) })
      }
    }
    const ids = message.mutations.map((m) => m.id)
    if (message.mutations.length > 0)
      from.deliver({ type: 'ack', applied: ids, rejected: [], failed: [] })
    if (changes.length > 0)
      for (const device of this.devices)
        device.deliver({ type: 'changes', changes, upTo: 0, more: false, live: true })
    if (message.type === 'sync') {
      const newer = [...this.rows.values()]
        .filter((e) => e.seq > message.since)
        .sort((a, b) => a.seq - b.seq)
      const page = newer.slice(0, 2)
      from.deliver({
        type: 'changes',
        changes: page.map((e) => ({
          seq: e.seq,
          table: e.table,
          row: wireOf(
            [...this.rows.entries()].find(([, v]) => v === e)?.[0].split(':')[1] as string,
            e.state,
          ),
        })),
        upTo: page.at(-1)?.seq ?? message.since,
        more: newer.length > page.length,
        live: false,
      })
    }
  }
}

class FakeDevice {
  online = false
  engine!: SyncEngine
  constructor(
    readonly server: FakeServer,
    readonly name: string,
  ) {}
  async start(now: () => number) {
    this.engine = await SyncEngine.open({
      db: new LocalDb(`flexhub-${this.name}-${Math.random()}`),
      send: (data) => {
        if (!this.online) return false
        this.server.receive(this, data)
        return true
      },
      now,
    })
    this.server.devices.add(this)
  }
  deliver(message: ServerMessage) {
    if (this.online) void this.engine.onMessage(JSON.stringify(message))
  }
  async connect() {
    this.online = true
    await this.engine.onConnected()
    await this.engine.idle()
  }
  disconnect() {
    this.online = false
  }
}

let time = 1795000000000
const now = () => ++time
let server: FakeServer
let a: FakeDevice
let b: FakeDevice
beforeEach(async () => {
  server = new FakeServer()
  a = new FakeDevice(server, 'a')
  b = new FakeDevice(server, 'b')
  await a.start(now)
  await b.start(now)
})
const settle = async () => {
  for (let i = 0; i < 4; i++) await Promise.all([a.engine.idle(), b.engine.idle()])
}
const names = async (d: FakeDevice) =>
  (await d.engine.rows('people')).map((r) => r.fields.gridName).sort()

describe('SyncEngine', () => {
  it('saves a write on the device at once, offline, and counts it as waiting', async () => {
    const id = await a.engine.create('people', { gridName: 'Doe, Jane' })
    expect((await a.engine.row('people', id))?.fields.gridName).toBe('Doe, Jane')
    expect(a.engine.getPending()).toBe(1)
    expect(server.rows.size).toBe(0)
  })

  it('keeps a write the server could not take, and sends it again', async () => {
    // A server having a bad moment: it takes nothing and says so.
    const sent: Array<Extract<ClientMessage, { mutations: unknown }>> = []
    const lone = new FakeDevice(server, 'lone')
    await lone.start(now)
    lone.online = true
    lone.engine = await SyncEngine.open({
      db: new LocalDb(`flexhub-lone-${Math.random()}`),
      send: (raw) => {
        const message = parseClientMessage(raw) as ClientMessage
        if (message.type === 'ping') return true
        sent.push(message)
        if (message.mutations.length > 0)
          void lone.engine.onMessage(
            JSON.stringify({
              type: 'ack',
              applied: [],
              rejected: [],
              failed: message.mutations.map((m) => m.id),
            }),
          )
        return true
      },
      now,
    })
    const id = await lone.engine.create('people', { gridName: 'Keep, Me' })
    await lone.engine.onConnected()
    await lone.engine.idle()
    // The write is still on the device and still counted as waiting, not quietly dropped.
    expect((await lone.engine.row('people', id))?.fields.gridName).toBe('Keep, Me')
    expect(lone.engine.getPending()).toBe(1)
    expect(await lone.engine.stuckCount()).toBe(0)
    // Connecting again tries it from the top.
    const before = sent.length
    await lone.engine.onConnected()
    await lone.engine.idle()
    expect(sent.length).toBeGreaterThan(before)
    expect(sent.at(-1)?.mutations.some((m) => m.rowId === id)).toBe(true)
    expect(lone.engine.getPending()).toBe(1)
  })

  it('sends queued writes on connecting, then shows them on another device', async () => {
    await a.engine.create('people', { gridName: 'Doe, Jane' })
    await a.engine.create('people', { gridName: 'Roe, Rick' })
    await a.connect()
    await b.connect()
    await settle()
    expect(a.engine.getPending()).toBe(0)
    expect(await names(b)).toEqual(['Doe, Jane', 'Roe, Rick'])
  })

  it('delivers live edits while both are connected and keeps both devices’ edits to different fields', async () => {
    await a.connect()
    await b.connect()
    const id = await a.engine.create('people', { gridName: 'Doe, Jane' })
    await settle()
    await a.engine.update('people', id, { preferredName: 'Jay' })
    await b.engine.update('people', id, { employeeId: '1234' })
    await settle()
    for (const d of [a, b])
      expect((await d.engine.row('people', id))?.fields).toMatchObject({
        gridName: 'Doe, Jane',
        preferredName: 'Jay',
        employeeId: '1234',
      })
  })

  it('catches up across several pages after being away, and deletes carry over', async () => {
    await a.connect()
    const ids: string[] = []
    for (let i = 0; i < 5; i++) ids.push(await a.engine.create('people', { gridName: `P${i}` }))
    await settle()
    await a.engine.remove('people', ids[0] as string)
    await settle()
    await b.connect()
    await settle()
    expect(await names(b)).toEqual(['P1', 'P2', 'P3', 'P4'])
  })

  it('resends everything unconfirmed after a drop, without duplicating or losing writes', async () => {
    await a.connect()
    await b.connect()
    const id = await a.engine.create('people', { gridName: 'Doe' })
    await settle()
    a.disconnect()
    await a.engine.update('people', id, { preferredName: 'Offline edit' })
    await a.engine.create('people', { gridName: 'Made offline' })
    expect(a.engine.getPending()).toBe(2)
    await a.connect()
    await settle()
    expect(a.engine.getPending()).toBe(0)
    expect(await names(b)).toEqual(['Doe', 'Made offline'])
    expect((await b.engine.row('people', id))?.fields.preferredName).toBe('Offline edit')
  })

  it('keeps the same state on every device through random drops and edits', async () => {
    let seed = 7
    const random = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296
      return seed / 4294967296
    }
    await a.connect()
    await b.connect()
    const id = await a.engine.create('people', { gridName: 'Start' })
    await settle()
    for (let step = 0; step < 40; step++) {
      const device = random() < 0.5 ? a : b
      const roll = random()
      if (roll < 0.2) {
        device.disconnect()
      } else if (roll < 0.4) {
        await device.connect()
      } else {
        const field = ['gridName', 'preferredName', 'employeeId'][
          Math.floor(random() * 3)
        ] as string
        await device.engine.update('people', id, { [field]: `${device.name}${step}` })
      }
      await settle()
    }
    await a.connect()
    await b.connect()
    await settle()
    const [rowA, rowB] = await Promise.all([a, b].map((d) => d.engine.row('people', id)))
    expect(rowA?.fields).toEqual(rowB?.fields)
    expect(rowA?.clocks).toEqual(rowB?.clocks)
    expect(rowA?.fields).toEqual(server.rows.get(`people:${id}`)?.state.fields)
  })

  it('wipe empties the device but keeps the clock moving forward', async () => {
    await a.connect()
    await a.engine.create('people', { gridName: 'Doe' })
    await settle()
    a.disconnect()
    await a.engine.create('people', { gridName: 'Unsent' })
    expect(a.engine.getPending()).toBe(1)
    const seen: string[] = []
    a.engine.subscribe((t) => seen.push([...t].join()))
    await a.engine.wipe()
    expect(await a.engine.rows('people')).toEqual([])
    expect(a.engine.getPending()).toBe(0)
    expect(seen).toHaveLength(1)
    // After signing back in, the device catches up from the start.
    await a.connect()
    await settle()
    expect(await names(a)).toEqual(['Doe'])
  })

  it('tells listeners which tables changed', async () => {
    const seen: string[] = []
    a.engine.subscribe((tables) => seen.push([...tables].join(',')))
    await a.engine.create('days', { date: '2026-12-06' })
    expect(seen).toEqual(['days'])
  })
  it('saves many changes in one step: announced once, all sent, and the same on another device', async () => {
    await a.connect()
    await b.connect()
    const seen: string[] = []
    a.engine.subscribe((tables) => seen.push([...tables].sort().join(',')))
    const person = await a.engine.create('people', { gridName: 'Keep' })
    seen.length = 0
    const ids = Array.from({ length: 250 }, () => uuidv7())
    const day = uuidv7()
    await a.engine.writeMany([
      ...ids.map((id, i) => ({
        table: 'people' as const,
        id,
        fields: { gridName: `Many ${i}`, deletedAt: null },
      })),
      { table: 'days', id: day, fields: { date: '2026-12-07', deletedAt: null } },
      { table: 'people', id: person, fields: {}, remove: true },
      // Two changes to one row in one step: both count.
      { table: 'people', id: ids[0] as string, fields: { preferredName: 'First' } },
    ])
    expect(seen).toEqual(['days,people'])
    await settle()
    expect(a.engine.getPending()).toBe(0)
    const rows = await b.engine.rows('people')
    expect(rows).toHaveLength(250)
    expect(rows.find((r) => r.id === ids[0])?.fields).toMatchObject({
      gridName: 'Many 0',
      preferredName: 'First',
    })
    expect(await b.engine.row('days', day)).toBeDefined()
  })
  it('says when it is catching up, and when it has everything', async () => {
    for (let i = 0; i < 5; i++) await a.engine.create('people', { gridName: `P${i}` })
    await a.connect()
    await settle()
    expect(b.engine.hasSynced()).toBe(false)
    const states: boolean[] = []
    b.engine.subscribeSync(() => states.push(b.engine.isCatchingUp()))
    await b.connect()
    await settle()
    expect(b.engine.isCatchingUp()).toBe(false)
    expect(b.engine.hasSynced()).toBe(true)
    expect(states[0]).toBe(true)
    expect(states.at(-1)).toBe(false)
    expect(b.engine.received).toBe(5)
  })
})
