import { isUuid, parseHlc, type TableName, type WireRow } from '@flexhub/shared'
import { getTableColumns } from 'drizzle-orm'
import type { PgColumn, PgTable } from 'drizzle-orm/pg-core'
import { syncedTables } from '../db/schema'

/** Columns that only the server sets. A device may never write them. */
const SERVER_ONLY = new Set(['id', 'userId', 'clocks', 'seq'])
const MAX_TEXT = 20_000
/** A whole store's grid as pasted: far longer than any other text, still well under a message. */
const MAX_PASTE = 300_000

export const tableFor = (name: TableName): PgTable => syncedTables[name]
const columnsOf = (name: TableName): Record<string, PgColumn> =>
  getTableColumns(tableFor(name)) as Record<string, PgColumn>

function acceptable(key: string, column: PgColumn, value: unknown): boolean {
  if (key === 'deletedAt') return value === null || (typeof value === 'string' && !!parseHlc(value))
  if (value === null) return !column.notNull
  switch (column.columnType) {
    case 'PgUUID':
      return isUuid(value)
    case 'PgText':
      return (
        typeof value === 'string' &&
        value.length <= (key === 'text' ? MAX_PASTE : MAX_TEXT) &&
        (column.enumValues === undefined || column.enumValues.includes(value))
      )
    case 'PgInteger':
      return Number.isInteger(value) && Math.abs(value as number) <= 2_000_000_000
    case 'PgBigInt53':
      return Number.isSafeInteger(value)
    case 'PgBoolean':
      return typeof value === 'boolean'
    case 'PgJsonb':
      if (key === 'badges')
        return (
          Array.isArray(value) &&
          value.length <= 20 &&
          value.every((b) => typeof b === 'string' && b.length <= 40)
        )
      if (key === 'people')
        return Array.isArray(value) && value.length <= 100 && value.every((id) => isUuid(id))
      if (key === 'support')
        return (
          Array.isArray(value) &&
          value.length <= 20 &&
          value.every(
            (v) =>
              typeof v === 'object' &&
              v !== null &&
              Object.keys(v).length === 3 &&
              typeof v.center === 'string' &&
              v.center.length > 0 &&
              v.center.length <= 80 &&
              Number.isSafeInteger(v.from) &&
              (v.to === null || (Number.isSafeInteger(v.to) && v.to >= v.from)),
          )
        )
      return true
    default:
      return false
  }
}

/** True when every field is a real, writable column of that table holding a value of the right type. */
export function validFields(name: TableName, fields: Record<string, unknown>): boolean {
  const columns = columnsOf(name)
  const entries = Object.entries(fields)
  if (entries.length === 0) return false
  return entries.every(([key, value]) => {
    const column = columns[key]
    return column !== undefined && !SERVER_ONLY.has(key) && acceptable(key, column, value)
  })
}

/** The columns a device sees, by property name. */
export const syncedKeys = (name: TableName): string[] =>
  Object.keys(columnsOf(name)).filter((k) => !SERVER_ONLY.has(k) || k === 'id')

/** A database row as it travels to devices: no owner, no sequence number, clocks included. */
export function toWire(name: TableName, row: Record<string, unknown>): WireRow {
  const wire: Record<string, unknown> = { clocks: row.clocks ?? {} }
  for (const key of syncedKeys(name)) wire[key] = row[key]
  return wire as WireRow
}
