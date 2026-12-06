import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { serve } from '@hono/node-server'
import { drizzle } from 'drizzle-orm/node-postgres'
import pg from 'pg'
import { createApp } from './app'
import { runMigrations } from './db/migrate'
import { loadEnv } from './env'

const env = loadEnv()

// Works from both src/index.ts (dev) and dist/server.js (production build):
// each sits one directory below apps/server.
const migrationsFolder = resolve(import.meta.dirname, '../drizzle')
const webRoot = resolve(import.meta.dirname, '../../web/dist')

let pool: pg.Pool | undefined
let checkDb: () => Promise<boolean> = async () => false

if (env.DATABASE_URL) {
  pool = new pg.Pool({ connectionString: env.DATABASE_URL, max: 10 })
  pool.on('error', (error) => console.error('postgres pool error:', error.message))
  await runMigrations(drizzle(pool), migrationsFolder)
  const activePool = pool
  checkDb = async () => {
    await activePool.query('select 1')
    return true
  }
  console.log('database ready, migrations applied')
} else {
  console.warn('DATABASE_URL is not set; running without a database')
}

const { app, injectWebSocket } = createApp({
  checkDb,
  webRoot: existsSync(webRoot) ? webRoot : undefined,
})

const server = serve({ fetch: app.fetch, port: env.PORT }, (info) => {
  console.log(`FlexHub listening on port ${info.port}`)
})
injectWebSocket(server)

function shutdown(signal: string) {
  console.log(`${signal} received, shutting down`)
  server.close(() => {
    void (pool?.end() ?? Promise.resolve()).finally(() => process.exit(0))
  })
  // Open sockets can keep close() waiting; do not hang the deploy.
  setTimeout(() => process.exit(0), 5000).unref()
}
process.on('SIGTERM', () => shutdown('SIGTERM'))
process.on('SIGINT', () => shutdown('SIGINT'))
