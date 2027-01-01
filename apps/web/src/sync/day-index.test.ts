import 'fake-indexeddb/auto'
import { uuidv7 } from '@flexhub/shared'
import Dexie from 'dexie'
import { describe, expect, it } from 'vitest'
import { LocalDb, type StoredRow } from './db'
import { SyncEngine } from './engine'

const open = async (name: string) =>
  SyncEngine.open({ db: new LocalDb(name), send: () => false, now: () => Date.UTC(2027, 0, 1) })

describe('reading one day', () => {
  it('keeps the day on the row and reads a day without touching the rest', async () => {
    const engine = await open(`day-${Math.random()}`)
    const mine = uuidv7()
    const other = uuidv7()
    const wanted = await engine.create('dayTms', { dayId: mine, personId: uuidv7(), startMin: 360 })
    await engine.create('dayTms', { dayId: other, personId: uuidv7(), startMin: 420 })
    await engine.create('dayTms', { dayId: other, personId: uuidv7(), startMin: 480 })
    // A row that belongs to no day is still readable the old way.
    await engine.create('people', { gridName: 'Noday, Ann' })

    const day = await engine.rowsForDay('dayTms', mine)
    expect(day.map((r) => r.id)).toEqual([wanted])
    expect(day[0]?.day).toBe(mine)
    expect(await engine.rowsForDay('dayTms', other)).toHaveLength(2)
    expect(await engine.rows('dayTms')).toHaveLength(3)
  })

  it('still finds a row after a change that does not mention the day', async () => {
    const engine = await open(`day-${Math.random()}`)
    const dayId = uuidv7()
    const id = await engine.create('scheduleEntries', { dayId, kind: 'break', startMin: 480 })
    // Marking it taken sets one field and says nothing about the day.
    await engine.update('scheduleEntries', id, { takenAt: 123 })
    const day = await engine.rowsForDay('scheduleEntries', dayId)
    expect(day).toHaveLength(1)
    expect(day[0]?.fields.takenAt).toBe(123)
  })

  it('leaves out rows that were deleted', async () => {
    const engine = await open(`day-${Math.random()}`)
    const dayId = uuidv7()
    const id = await engine.create('notes', { dayId, body: 'Gone' })
    await engine.create('notes', { dayId, body: 'Here' })
    await engine.remove('notes', id)
    expect((await engine.rowsForDay('notes', dayId)).map((r) => r.fields.body)).toEqual(['Here'])
  })

  it('lifts the day onto rows written before the index existed', async () => {
    const name = `upgrade-${Math.random()}`
    const dayId = uuidv7()
    const rowId = uuidv7()
    // A device that last ran the older version, with no day on its rows.
    const old = new Dexie(name)
    old.version(1).stores({ rows: '[table+id], table', outbox: '++n', meta: 'key' })
    await old.open()
    await old
      .table('rows')
      .put({ table: 'dayTms', id: rowId, fields: { dayId, startMin: 360 }, clocks: {} })
    old.close()

    const engine = await SyncEngine.open({ db: new LocalDb(name), send: () => false })
    const day = await engine.rowsForDay('dayTms', dayId)
    expect(day.map((r) => r.id)).toEqual([rowId])
    expect((day[0] as StoredRow).day).toBe(dayId)
  })
})
