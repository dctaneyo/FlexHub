import type { Mutation, RowState, TableName } from '@flexhub/shared'
import Dexie, { type Table } from 'dexie'

export interface StoredRow extends RowState {
  table: TableName
  id: string
}
export interface OutboxItem {
  /** Order the writes were made in. */
  n?: number
  mutation: Mutation
  /** How many times the server has failed to take it. Absent means none. */
  attempts?: number
}
export interface MetaItem {
  key: string
  value: unknown
}

/**
 * Everything this device keeps: a copy of every row, the writes the server has not confirmed yet,
 * and a few settings of the sync itself. It is what the app reads, so the app works with no network.
 */
export class LocalDb extends Dexie {
  rows!: Table<StoredRow, [string, string]>
  outbox!: Table<OutboxItem, number>
  meta!: Table<MetaItem, string>

  constructor(name = 'flexhub') {
    super(name)
    this.version(1).stores({
      rows: '[table+id], table',
      outbox: '++n',
      meta: 'key',
    })
  }
}
