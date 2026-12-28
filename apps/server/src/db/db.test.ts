import { resolve } from 'node:path'
import { PGlite } from '@electric-sql/pglite'
import { sql } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/pglite'
import { migrate } from 'drizzle-orm/pglite/migrator'
import { describe, expect, it } from 'vitest'

// PGlite is real Postgres compiled to WASM, so the generated SQL runs on an actual engine.
const migrationsFolder = resolve(import.meta.dirname, '../../drizzle')

describe('database migrations', () => {
  it('apply cleanly in order to an empty database', async () => {
    const db = drizzle(new PGlite())
    await expect(migrate(db, { migrationsFolder })).resolves.not.toThrow()
    const tables = await db.execute(
      sql`select table_name from information_schema.tables where table_schema = 'public' order by 1`,
    )
    expect((tables.rows as Array<{ table_name: string }>).map((r) => r.table_name)).toEqual([
      'batch_events',
      'day_tms',
      'days',
      'imports',
      'notes',
      'people',
      'schedule_entries',
      'sessions',
      'settings',
      'spikes',
      'users',
    ])
  })

  it('are idempotent when run twice, as they are on every boot', async () => {
    const db = drizzle(new PGlite())
    await migrate(db, { migrationsFolder })
    await expect(migrate(db, { migrationsFolder })).resolves.not.toThrow()
  })
})
