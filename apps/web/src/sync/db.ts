import type { Mutation, RowState, TableName } from '@flexhub/shared'
import Dexie, { type Table } from 'dexie'

export interface StoredRow extends RowState {
  table: TableName
  id: string
  /**
   * The day this row belongs to, lifted out of `fields` so a day can be read straight from an
   * index. Without it, showing one day means reading every row of the table and throwing nearly
   * all of them away, which gets slower every week. Absent on rows that belong to no day.
   */
  day?: string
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
    // Lift the day out of each row's fields and index it. Runs once, on the first open after
    // this version ships.
    this.version(2)
      .stores({
        rows: '[table+id], table, [table+day]',
        outbox: '++n',
        meta: 'key',
      })
      .upgrade((tx) =>
        tx
          .table<StoredRow>('rows')
          .toCollection()
          .modify((row) => {
            const day = (row.fields as Record<string, unknown>)?.dayId
            if (typeof day === 'string') row.day = day
          }),
      )
  }
}
