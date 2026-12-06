import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { serve } from '@hono/node-server'
import { drizzle } from 'drizzle-orm/node-postgres'
import { migrate } from 'drizzle-orm/node-postgres/migrator'
import pg from 'pg'
import { createApp } from './app'
import * as schema from './db/schema'
import type { Db } from './db/types'
import { loadEnv } from './env'

const env = loadEnv()

// Works from both src/index.ts (dev) and dist/server.js (production build):
// each sits one directory below apps/server.
const migrationsFolder = resolve(import.meta.dirname, '../drizzle')
const webRoot = resolve(import.meta.dirname, '../../web/dist')

async function openDatabase(): Promise<{ db: Db; close: () => Promise<void> }> {
  if (env.DATABASE_URL) {
    const pool = new pg.Pool({ connectionString: env.DATABASE_URL, max: 10 })
    pool.on('error', (error) => console.error('postgres pool error:', error.message))
    const db = drizzle(pool, { schema })
    await migrate(db, { migrationsFolder })
    console.log('database ready, migrations applied')
    return { db, close: () => pool.end() }
  }

  // No DATABASE_URL: run on a real Postgres engine held in memory. Nothing survives a restart,
  // so this is for local development and tests only. Production refuses to start without a URL.
  const { PGlite } = await import('@electric-sql/pglite')
  const { drizzle: drizzleMemory } = await import('drizzle-orm/pglite')
  const { migrate: migrateMemory } = await import('drizzle-orm/pglite/migrator')
  const memory = new PGlite()
  const db = drizzleMemory(memory, { schema })
  await migrateMemory(db, { migrationsFolder })
  console.warn('DATABASE_URL is not set: using an in-memory database. Data is lost on restart.')
  return { db, close: () => memory.close() }
}

const { db, close } = await openDatabase()

if (!env.SETUP_CODE) {
  console.warn('SETUP_CODE is not set: the first PIN cannot be created until it is.')
}

const { app, injectWebSocket } = createApp({
  db,
  setupCode: env.SETUP_CODE,
  gridReader: env.OPENAI_API_KEY
    ? { apiKey: env.OPENAI_API_KEY, model: env.GRID_MODEL }
    : undefined,
  secureCookies: env.NODE_ENV === 'production',
  webRoot: existsSync(webRoot) ? webRoot : undefined,
})

const server = serve({ fetch: app.fetch, port: env.PORT }, (info) => {
  console.log(`FlexHub listening on port ${info.port}`)
})
injectWebSocket(server)

function shutdown(signal: string) {
  console.log(`${signal} received, shutting down`)
  server.close(() => {
    void close().finally(() => process.exit(0))
  })
  // Open sockets can keep close() waiting; do not hang the deploy.
  setTimeout(() => process.exit(0), 5000).unref()
}
process.on('SIGTERM', () => shutdown('SIGTERM'))
process.on('SIGINT', () => shutdown('SIGINT'))
