import { describe, expect, it } from 'vitest'
import { compareHlc, formatHlc, HlcClock, parseHlc } from './hlc'
import { isDeleted, mergeMutation, mergeStates, newestClock, stateOf, wireOf } from './merge'
import { parseClientMessage, parseServerMessage } from './protocol'
import { deviceId, isUuid, uuidv7 } from './uuid'

describe('hybrid logical clock', () => {
  it('formats so that plain text order is time order', () => {
    const a = formatHlc({ wall: 999, counter: 0, node: 'aaaa' })
    const b = formatHlc({ wall: 1000, counter: 0, node: 'aaaa' })
    const c = formatHlc({ wall: 1000, counter: 1, node: 'aaaa' })
    expect([c, a, b].sort()).toEqual([a, b, c])
    expect(parseHlc(c)).toEqual({ wall: 1000, counter: 1, node: 'aaaa' })
  })

  it('rejects malformed timestamps', () => {
    for (const bad of [
      '',
      'x',
      '1-1-a',
      '0001795000000000-00001-UPPER',
      '0001795000000000-00001-',
    ]) {
      expect(parseHlc(bad), bad).toBeNull()
    }
  })

  it('never repeats or goes backwards, even when the wall clock stalls or steps back', () => {
    let now = 5000
    const clock = new HlcClock({ node: 'dev1', now: () => now })
    const seen = [clock.next(), clock.next(), clock.next()]
    now = 4000 // the phone's clock jumps backwards
    seen.push(clock.next(), clock.next())
    now = 6000
    seen.push(clock.next())
    expect([...seen].sort()).toEqual(seen)
    expect(new Set(seen).size).toBe(seen.length)
  })

  it('puts a write after anything it has seen from another device', () => {
    const slow = new HlcClock({ node: 'slow', now: () => 1000 })
    const fast = new HlcClock({ node: 'fast', now: () => 9000 })
    const theirs = fast.next()
    slow.observe(theirs)
    expect(compareHlc(slow.next(), theirs)).toBeGreaterThan(0)
  })

  it('resumes after a restart without reusing a timestamp', () => {
    const first = new HlcClock({ node: 'dev1', now: () => 7000 })
    first.next()
    const last = first.next()
    const restarted = new HlcClock({ node: 'dev1', now: () => 7000, last })
    expect(compareHlc(restarted.next(), last)).toBeGreaterThan(0)
  })

  it('refuses an invalid device id', () => {
    expect(() => new HlcClock({ node: 'Bad Id' })).toThrow()
  })
})

describe('ids', () => {
  it('makes valid UUIDs that sort by time and never collide', () => {
    const ids = [1000, 1001, 2000].map((t) => uuidv7(t))
    for (const id of ids) {
      expect(isUuid(id)).toBe(true)
      expect(id[14]).toBe('7')
    }
    expect([...ids].sort()).toEqual(ids)
    expect(new Set(Array.from({ length: 500 }, () => uuidv7(5000))).size).toBe(500)
  })

  it('makes short device ids the clock accepts', () => {
    const id = deviceId()
    expect(id).toMatch(/^[a-z0-9]{8}$/)
    expect(() => new HlcClock({ node: id })).not.toThrow()
  })
})

describe('merging', () => {
  const t = (n: number, node = 'a') => formatHlc({ wall: n, counter: 0, node })

  it('creates a row from its first write', () => {
    const { state, changed } = mergeMutation(undefined, { fields: { name: 'Niah' }, clock: t(1) })
    expect(changed).toBe(true)
    expect(state).toEqual({ fields: { name: 'Niah' }, clocks: { name: t(1) } })
  })

  it('keeps the later write to a field, whichever arrives first', () => {
    const early = { fields: { name: 'A' }, clock: t(1) }
    const late = { fields: { name: 'B' }, clock: t(2) }
    const forward = mergeMutation(mergeMutation(undefined, early).state, late).state
    const backward = mergeMutation(mergeMutation(undefined, late).state, early).state
    expect(forward).toEqual(backward)
    expect(forward.fields.name).toBe('B')
  })

  it('keeps edits to different fields from different devices', () => {
    let state = mergeMutation(undefined, {
      fields: { name: 'Niah', badge: 'SE' },
      clock: t(1),
    }).state
    state = mergeMutation(state, { fields: { name: 'Nia' }, clock: t(3, 'p') }).state
    state = mergeMutation(state, { fields: { badge: 'ODTM' }, clock: t(2, 'q') }).state
    expect(state.fields).toEqual({ name: 'Nia', badge: 'ODTM' })
  })

  it('does nothing when the same write arrives again', () => {
    const w = { fields: { name: 'A' }, clock: t(1) }
    const once = mergeMutation(undefined, w).state
    const twice = mergeMutation(once, w)
    expect(twice.changed).toBe(false)
    expect(twice.state).toEqual(once)
  })

  it('reports no change when an older write loses', () => {
    const base = mergeMutation(undefined, { fields: { name: 'B' }, clock: t(5) }).state
    expect(mergeMutation(base, { fields: { name: 'A' }, clock: t(2) }).changed).toBe(false)
  })

  it('deletes and restores with the same rule, so Undo works', () => {
    let state = mergeMutation(undefined, {
      fields: { name: 'A', deletedAt: null },
      clock: t(1),
    }).state
    state = mergeMutation(state, { fields: { deletedAt: t(2) }, clock: t(2) }).state
    expect(isDeleted(state.fields)).toBe(true)
    state = mergeMutation(state, { fields: { deletedAt: null }, clock: t(3) }).state
    expect(isDeleted(state.fields)).toBe(false)
    // An older delete arriving late does not bring it back down.
    state = mergeMutation(state, { fields: { deletedAt: t(2) }, clock: t(2) }).state
    expect(isDeleted(state.fields)).toBe(false)
  })

  it('merges whole row states the same way', () => {
    const a = { fields: { x: 1, y: 1 }, clocks: { x: t(5), y: t(1) } }
    const b = { fields: { x: 2, y: 2 }, clocks: { x: t(2), y: t(4) } }
    expect(mergeStates(a, b).state.fields).toEqual({ x: 1, y: 2 })
    expect(mergeStates(b, a).state.fields).toEqual({ x: 1, y: 2 })
    expect(mergeStates(a, a).changed).toBe(false)
    expect(mergeStates(undefined, a).changed).toBe(true)
  })

  it('converges to one state whatever order any set of writes arrives in', () => {
    // A small seeded generator so a failure can be replayed.
    let seed = 12345
    const random = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296
      return seed / 4294967296
    }
    const names = ['name', 'badge', 'deletedAt', 'start']
    for (let round = 0; round < 50; round++) {
      const writes = Array.from({ length: 12 }, (_, i) => ({
        fields: Object.fromEntries(
          names.filter(() => random() < 0.5).map((n) => [n, `${n}-${Math.floor(random() * 5)}`]),
        ),
        // Real clocks are unique per device write, so the counter makes each one distinct.
        clock: formatHlc({
          wall: 1 + Math.floor(random() * 8),
          counter: i,
          node: ['p', 'q', 'r'][i % 3] as string,
        }),
      }))
      const apply = (order: typeof writes) =>
        order.reduce<ReturnType<typeof mergeMutation>['state'] | undefined>(
          (state, w) => mergeMutation(state, w).state,
          undefined,
        )
      const shuffled = [...writes].sort(() => random() - 0.5)
      const duplicated = [...shuffled, ...shuffled.slice(0, 5)]
      expect(apply(shuffled)).toEqual(apply(writes))
      expect(apply(duplicated)).toEqual(apply(writes))
    }
  })

  it('converts between rows on the wire and merge state', () => {
    const state = { fields: { name: 'A' }, clocks: { name: t(1) } }
    const wire = wireOf('row-1', state)
    expect(wire).toEqual({ id: 'row-1', name: 'A', clocks: { name: t(1) } })
    expect(stateOf(wire)).toEqual(state)
    expect(newestClock({ a: t(1), b: t(9), c: t(3) })).toBe(t(9))
    expect(newestClock({})).toBeUndefined()
  })
})

describe('protocol', () => {
  const row = '10000000-0000-4000-8000-000000000001'
  const clock = formatHlc({ wall: 1795000000000, counter: 0, node: 'abc' })
  const mutation = { id: 'm1', table: 'notes', rowId: row, fields: { body: 'x' }, clock }

  it('reads a sync and a push', () => {
    expect(
      parseClientMessage(JSON.stringify({ type: 'sync', since: 4, mutations: [mutation] })),
    ).toEqual({
      type: 'sync',
      since: 4,
      mutations: [mutation],
    })
    expect(parseClientMessage(JSON.stringify({ type: 'push', mutations: [] }))).toEqual({
      type: 'push',
      mutations: [],
    })
    expect(parseClientMessage('{"type":"ping"}')).toEqual({ type: 'ping' })
  })

  it('ignores anything malformed or oversized', () => {
    const bad = [
      'not json',
      'null',
      '{"type":"nope"}',
      JSON.stringify({ type: 'sync', since: -1, mutations: [] }),
      JSON.stringify({ type: 'sync', since: 1.5, mutations: [] }),
      JSON.stringify({ type: 'push', mutations: [{ ...mutation, table: 'users' }] }),
      JSON.stringify({ type: 'push', mutations: [{ ...mutation, rowId: 'not-a-uuid' }] }),
      JSON.stringify({ type: 'push', mutations: [{ ...mutation, clock: 'nope' }] }),
      JSON.stringify({ type: 'push', mutations: [{ ...mutation, fields: [] }] }),
      JSON.stringify({ type: 'push', mutations: Array.from({ length: 201 }, () => mutation) }),
      JSON.stringify({ type: 'push', mutations: [], pad: 'x'.repeat(600_000) }),
    ]
    for (const raw of bad) expect(parseClientMessage(raw), raw.slice(0, 60)).toBeNull()
  })

  it('reads the server messages', () => {
    expect(parseServerMessage('{"type":"hello"}')).toEqual({ type: 'hello' })
    expect(parseServerMessage('{"type":"pong"}')).toEqual({ type: 'pong' })
    expect(
      parseServerMessage('{"type":"ack","applied":["a"],"rejected":[],"failed":["c"]}'),
    ).toEqual({ type: 'ack', applied: ['a'], rejected: [], failed: ['c'] })
    // A server from before the field sends none, which reads as nothing failed.
    expect(parseServerMessage('{"type":"ack","applied":["a"],"rejected":[]}')).toEqual({
      type: 'ack',
      applied: ['a'],
      rejected: [],
      failed: [],
    })
    expect(parseServerMessage('{"type":"changes","changes":[],"upTo":3}')).toEqual({
      type: 'changes',
      changes: [],
      upTo: 3,
      more: false,
      live: false,
    })
    expect(parseServerMessage('{"type":"ack"}')).toBeNull()
    expect(parseServerMessage('garbage')).toBeNull()
  })
})
