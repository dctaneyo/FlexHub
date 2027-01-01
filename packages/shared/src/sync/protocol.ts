import { parseHlc } from './hlc'
import type { WireRow } from './merge'
import { isUuid } from './uuid'

/** The tables that sync. Matches the server's synced tables. */
export const TABLE_NAMES = [
  'people',
  'days',
  'dayTms',
  'spikes',
  'scheduleEntries',
  'batchEvents',
  'notes',
  'settings',
  'imports',
] as const
export type TableName = (typeof TABLE_NAMES)[number]

export const isTableName = (value: unknown): value is TableName =>
  typeof value === 'string' && (TABLE_NAMES as readonly string[]).includes(value)

/** One write to one row. Applying it twice, or out of order, is safe. */
export interface Mutation {
  /** Unique per write, so the server can tell the device which ones it has taken. */
  id: string
  table: TableName
  rowId: string
  fields: Record<string, unknown>
  /** Timestamp of this write, for every field in it. */
  clock: string
}

export interface Change {
  /** Position in the server's change log. Devices remember the highest they have seen. */
  seq: number
  table: TableName
  row: WireRow
}

export type ClientMessage =
  /** On connecting: send unsent writes and ask for everything after `since`. */
  | { type: 'sync'; since: number; mutations: Mutation[] }
  /** While connected: send new writes. */
  | { type: 'push'; mutations: Mutation[] }
  | { type: 'ping' }

export type ServerMessage =
  /** `version` is the server's build of the web app, so a device can tell it is out of date. */
  | { type: 'hello'; version?: string }
  /**
   * `rejected` can never be applied and the device should drop it. `failed` hit something passing,
   * such as a lost connection, so the device keeps it and sends it again.
   */
  | { type: 'ack'; applied: string[]; rejected: string[]; failed: string[] }
  /**
   * Rows that changed. A reply to `sync` is a page of the catch-up: `upTo` is the position to
   * resume from and `more` says another page follows. A `live` message is a change made while
   * the device was connected; it never moves the catch-up position.
   */
  | { type: 'changes'; changes: Change[]; upTo: number; more: boolean; live: boolean }
  | { type: 'pong' }

export const MAX_MUTATIONS_PER_MESSAGE = 200
export const MAX_MESSAGE_BYTES = 512 * 1024

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

function parseMutation(value: unknown): Mutation | null {
  if (!isObject(value)) return null
  const { id, table, rowId, fields, clock } = value
  if (typeof id !== 'string' || id.length === 0 || id.length > 64) return null
  if (!isTableName(table) || !isUuid(rowId) || !isObject(fields)) return null
  if (typeof clock !== 'string' || !parseHlc(clock)) return null
  return { id, table, rowId, fields, clock }
}

/** Reads a message from a device. Anything malformed is null and gets ignored. */
export function parseClientMessage(raw: string): ClientMessage | null {
  if (raw.length > MAX_MESSAGE_BYTES) return null
  let value: unknown
  try {
    value = JSON.parse(raw)
  } catch {
    return null
  }
  if (!isObject(value)) return null
  if (value.type === 'ping') return { type: 'ping' }
  if (value.type !== 'sync' && value.type !== 'push') return null
  if (!Array.isArray(value.mutations) || value.mutations.length > MAX_MUTATIONS_PER_MESSAGE)
    return null
  const mutations: Mutation[] = []
  for (const item of value.mutations) {
    const parsed = parseMutation(item)
    if (!parsed) return null
    mutations.push(parsed)
  }
  if (value.type === 'push') return { type: 'push', mutations }
  const since = value.since
  if (typeof since !== 'number' || !Number.isInteger(since) || since < 0) return null
  return { type: 'sync', since, mutations }
}

/** Reads a message from the server. */
export function parseServerMessage(raw: string): ServerMessage | null {
  let value: unknown
  try {
    value = JSON.parse(raw)
  } catch {
    return null
  }
  if (!isObject(value)) return null
  switch (value.type) {
    case 'hello':
      return typeof value.version === 'string'
        ? { type: 'hello', version: value.version }
        : { type: 'hello' }
    case 'pong':
      return { type: 'pong' }
    case 'ack':
      return Array.isArray(value.applied) && Array.isArray(value.rejected)
        ? {
            type: 'ack',
            applied: value.applied.map(String),
            rejected: value.rejected.map(String),
            // A server from before this field sends none, which means nothing failed.
            failed: Array.isArray(value.failed) ? value.failed.map(String) : [],
          }
        : null
    case 'changes':
      return Array.isArray(value.changes) && typeof value.upTo === 'number'
        ? {
            type: 'changes',
            changes: value.changes as Change[],
            upTo: value.upTo,
            more: value.more === true,
            live: value.live === true,
          }
        : null
    default:
      return null
  }
}
