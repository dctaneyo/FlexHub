import { resolve } from 'node:path'
import { PGlite } from '@electric-sql/pglite'
import { getTableColumns, getTableName, sql } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/pglite'
import { migrate } from 'drizzle-orm/pglite/migrator'
import { beforeAll, describe, expect, it } from 'vitest'
import {
  batchEvents,
  days,
  dayTms,
  notes,
  people,
  scheduleEntries,
  sessions,
  settings,
  spikes,
  syncedTables,
  users,
} from './schema'

const migrationsFolder = resolve(import.meta.dirname, '../../drizzle')

async function freshDb() {
  const db = drizzle(new PGlite())
  await migrate(db, { migrationsFolder })
  return db
}

const A = '00000000-0000-4000-8000-00000000000a'
const B = '00000000-0000-4000-8000-00000000000b'
const id = (n: number) => `10000000-0000-4000-8000-${String(n).padStart(12, '0')}`

describe('every synced table is ready to sync', () => {
  it('lists all the entity tables', () => {
    expect(Object.keys(syncedTables).sort()).toEqual([
      'batchEvents',
      'dayTms',
      'days',
      'imports',
      'notes',
      'people',
      'scheduleEntries',
      'settings',
      'spikes',
    ])
  })

  for (const [name, table] of Object.entries(syncedTables)) {
    it(`${name} has the columns sync needs`, () => {
      const columns = Object.keys(getTableColumns(table))
      for (const required of ['id', 'userId', 'clocks', 'deletedAt']) {
        expect(columns, `${name} is missing ${required}`).toContain(required)
      }
    })
  }

  it('does not tie entities together with foreign keys, so out-of-order changes are accepted', async () => {
    const db = await freshDb()
    const result = await db.execute(
      sql`select tc.table_name from information_schema.table_constraints tc
          where tc.constraint_type = 'FOREIGN KEY' and tc.table_schema = 'public' order by 1`,
    )
    const withForeignKeys = (result.rows as Array<{ table_name: string }>).map((r) => r.table_name)
    // Only ownership links to users. Entity-to-entity references are plain ids.
    expect(withForeignKeys.sort()).toEqual(
      [...Object.values(syncedTables).map((t) => getTableName(t)), 'sessions'].sort(),
    )
    const targets = await db.execute(
      sql`select distinct ccu.table_name as target from information_schema.constraint_column_usage ccu
          join information_schema.table_constraints tc on tc.constraint_name = ccu.constraint_name
          where tc.constraint_type = 'FOREIGN KEY' and tc.table_schema = 'public'`,
    )
    expect((targets.rows as Array<{ target: string }>).map((r) => r.target)).toEqual(['users'])
  })
})

describe('constraints', () => {
  let db: Awaited<ReturnType<typeof freshDb>>

  beforeAll(async () => {
    db = await freshDb()
    await db.insert(users).values([
      { id: A, pinHash: 'x' },
      { id: B, pinHash: 'y' },
    ])
  })

  it('stores a person once per employee ID for each user, but allows the same ID for another user', async () => {
    await db
      .insert(people)
      .values({ id: id(1), userId: A, employeeId: '1258', gridName: 'Jos, Niah Cel' })
    await expect(
      db.insert(people).values({ id: id(2), userId: A, employeeId: '1258', gridName: 'Jos, Niah' }),
    ).rejects.toThrow()
    await expect(
      db
        .insert(people)
        .values({ id: id(3), userId: B, employeeId: '1258', gridName: 'Jos, Niah Cel' }),
    ).resolves.toBeDefined()
  })

  it('allows several people with no employee ID (support team members added by name)', async () => {
    await db.insert(people).values({ id: id(4), userId: A, employeeId: null, gridName: 'Marcus' })
    await expect(
      db.insert(people).values({ id: id(5), userId: A, employeeId: null, gridName: 'Dana' }),
    ).resolves.toBeDefined()
  })

  it('keeps one day per date for each user', async () => {
    await db.insert(days).values({ id: id(10), userId: A, date: '2026-11-30' })
    await expect(
      db.insert(days).values({ id: id(11), userId: A, date: '2026-11-30' }),
    ).rejects.toThrow()
    await expect(
      db.insert(days).values({ id: id(12), userId: B, date: '2026-11-30' }),
    ).resolves.toBeDefined()
  })

  it('keeps one setting per key for each user', async () => {
    await db
      .insert(settings)
      .values({ id: id(20), userId: A, key: 'cutoffs', value: { start: 180, end: 1320 } })
    await expect(
      db.insert(settings).values({ id: id(21), userId: A, key: 'cutoffs', value: {} }),
    ).rejects.toThrow()
  })

  it('stores the break and meal kinds only', async () => {
    const base = { userId: A, dayId: id(10), dayTmId: id(30), startMin: 600, lengthMin: 15 }
    await expect(
      db.insert(scheduleEntries).values({ id: id(40), ...base, kind: 'break' }),
    ).resolves.toBeDefined()
    await expect(
      db.insert(scheduleEntries).values({ id: id(41), ...base, kind: 'meal' }),
    ).resolves.toBeDefined()
    await expect(
      db.insert(scheduleEntries).values({ id: id(42), ...base, kind: 'nap' as 'break' }),
    ).rejects.toThrow()
  })

  it('holds shifts that run past midnight', async () => {
    await expect(
      db.insert(dayTms).values({
        id: id(30),
        userId: A,
        dayId: id(10),
        personId: id(1),
        startMin: 1290, // 9:30p
        endMin: 1800, // 6:00a the next day
        source: 'import',
      }),
    ).resolves.toBeDefined()
  })

  it('stores timer events as epoch milliseconds and lets a running timer have no stop yet', async () => {
    const started = 1_795_000_000_000
    await db
      .insert(batchEvents)
      .values({ id: id(50), userId: A, dayId: id(10), dayTmId: id(30), startedAt: started })
    const [row] = await db.select().from(batchEvents)
    expect(row?.startedAt).toBe(started)
    expect(row?.stoppedAt).toBeNull()
  })

  it('stores notes with their kind, pin, task and completion state', async () => {
    await db.insert(notes).values({
      id: id(60),
      userId: A,
      dayId: id(10),
      body: 'Great pace on carts',
      kind: 'recognition',
      pinned: true,
      isTask: true,
      createdAt: 1_795_000_000_000,
    })
    const [row] = await db.select().from(notes)
    expect(row).toMatchObject({ pinned: true, isTask: true, doneAt: null, kind: 'recognition' })
  })

  it('stores spikes as a start time and how many extra team members are needed', async () => {
    await expect(
      db.insert(spikes).values({ id: id(70), userId: A, dayId: id(10), startMin: 600, delta: 15 }),
    ).resolves.toBeDefined()
  })

  it('starts every synced row with empty clocks and not deleted', async () => {
    const [row] = await db.select().from(spikes)
    expect(row?.clocks).toEqual({})
    expect(row?.deletedAt).toBeNull()
  })

  it('removes a user’s data when the user is removed', async () => {
    await db.insert(users).values({ id: '00000000-0000-4000-8000-00000000000c', pinHash: 'z' })
    await db
      .insert(days)
      .values({ id: id(80), userId: '00000000-0000-4000-8000-00000000000c', date: '2027-01-01' })
    await db.execute(sql`delete from users where id = '00000000-0000-4000-8000-00000000000c'`)
    const left = await db.execute(sql`select count(*)::int as n from days where id = ${id(80)}`)
    expect((left.rows[0] as { n: number }).n).toBe(0)
  })
})

describe('auth tables', () => {
  it('counts failed attempts and lockout on the user, and ties sessions to a user', async () => {
    const db = await freshDb()
    await db.insert(users).values({ id: A, pinHash: 'x' })
    const [user] = await db.select().from(users)
    expect(user).toMatchObject({ failedAttempts: 0, lockedUntil: null })
    await db.insert(sessions).values({
      tokenHash: 'abc',
      userId: A,
      expiresAt: new Date(Date.now() + 1000),
    })
    const [session] = await db.select().from(sessions)
    expect(session?.userId).toBe(A)
    expect(session?.createdAt).toBeInstanceOf(Date)
  })

  it('drops the placeholder table from Task 1', async () => {
    const db = await freshDb()
    const result = await db.execute(
      sql`select table_name from information_schema.tables where table_schema = 'public' and table_name = 'app_info'`,
    )
    expect(result.rows).toHaveLength(0)
  })
})
