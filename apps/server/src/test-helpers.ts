import { resolve } from 'node:path'
import { PGlite } from '@electric-sql/pglite'
import { drizzle } from 'drizzle-orm/pglite'
import { migrate } from 'drizzle-orm/pglite/migrator'
import { type AppConfig, createApp } from './app'
import * as schema from './db/schema'
import type { Db } from './db/types'

const migrationsFolder = resolve(import.meta.dirname, '../drizzle')

/** A fresh, fully migrated, real Postgres in memory. */
export async function memoryDb(): Promise<Db> {
  const db = drizzle(new PGlite(), { schema })
  await migrate(db, { migrationsFolder })
  return db
}

export const SETUP_CODE = 'test-setup-code-123'
export const PIN = '246810'

/** A clock the test can move forward. */
export function fakeClock(start = Date.UTC(2026, 11, 6, 12, 0, 0)) {
  let now = start
  return {
    now: () => now,
    advance: (ms: number) => {
      now += ms
    },
  }
}

export async function testApp(overrides: Partial<AppConfig> = {}) {
  const db = await memoryDb()
  const clock = fakeClock()
  const built = createApp({
    db,
    setupCode: SETUP_CODE,
    secureCookies: false,
    now: clock.now,
    ...overrides,
  })
  return { ...built, db, clock }
}

type Json = Record<string, unknown>

/** Sends JSON the way the browser app does. */
export function postJson(
  app: { request: (path: string, init?: RequestInit) => Response | Promise<Response> },
  path: string,
  body: unknown,
  headers: Record<string, string> = {},
) {
  return app.request(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-real-ip': '203.0.113.7', ...headers },
    body: JSON.stringify(body),
  })
}

/** Pulls the session cookie out of a response so the next request can send it. */
export function cookieFrom(response: Response): string | null {
  const header = response.headers.get('set-cookie')
  const match = header?.match(/fh_session=([^;]*)/)
  return match?.[1] ? `fh_session=${match[1]}` : null
}

export async function jsonOf(response: Response): Promise<Json> {
  return (await response.json()) as Json
}
