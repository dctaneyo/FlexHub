import { resolve } from 'node:path'
import { PGlite } from '@electric-sql/pglite'
import { eq } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/pglite'
import { migrate } from 'drizzle-orm/pglite/migrator'
import { describe, expect, it } from 'vitest'
import { appInfo } from './schema'

// PGlite is real Postgres compiled to WASM, so the generated SQL runs on an actual engine.
const migrationsFolder = resolve(import.meta.dirname, '../../drizzle')

describe('database migrations', () => {
  it('applies cleanly to an empty database and the table is usable', async () => {
    const db = drizzle(new PGlite())
    await migrate(db, { migrationsFolder })

    await db.insert(appInfo).values({ key: 'schema', value: '0' })
    const rows = await db.select().from(appInfo).where(eq(appInfo.key, 'schema'))

    expect(rows).toHaveLength(1)
    expect(rows[0]?.value).toBe('0')
    expect(rows[0]?.updatedAt).toBeInstanceOf(Date)
  })

  it('is idempotent when run twice', async () => {
    const db = drizzle(new PGlite())
    await migrate(db, { migrationsFolder })
    await expect(migrate(db, { migrationsFolder })).resolves.not.toThrow()
  })
})
