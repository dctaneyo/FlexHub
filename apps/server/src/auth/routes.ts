import { createHash, timingSafeEqual } from 'node:crypto'
import { eq, sql } from 'drizzle-orm'
import { type Context, Hono, type MiddlewareHandler } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import { users } from '../db/schema'
import type { Db } from '../db/types'
import { hashPin, isValidPin, lockoutSeconds, PIN_LENGTH, verifyPin } from './pin'
import { RateLimiter } from './rateLimit'
import {
  createSession,
  deleteSession,
  findSession,
  SESSION_COOKIE,
  SESSION_MAX_AGE_SECONDS,
} from './session'

export interface AuthDeps {
  db: Db
  /** One-time code that allows the very first PIN to be set. Setup is off without it. */
  setupCode?: string
  secureCookies: boolean
  now: () => number
}

const FREE_TRIES = 5

/** Compares two strings in constant time, whatever their lengths. */
function sameSecret(given: unknown, expected: string): boolean {
  if (typeof given !== 'string') return false
  const a = createHash('sha256').update(given).digest()
  const b = createHash('sha256').update(expected).digest()
  return timingSafeEqual(a, b)
}

function clientAddress(c: Context): string {
  return (
    c.req.header('x-real-ip') ?? c.req.header('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown'
  )
}

function issueCookie(c: Context, token: string, secure: boolean) {
  setCookie(c, SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'Strict',
    secure,
    path: '/',
    maxAge: SESSION_MAX_AGE_SECONDS,
  })
}

/** Who is signed in, from the session cookie. Renews the cookie when the session is extended. */
export async function currentUser(c: Context, deps: AuthDeps): Promise<string | null> {
  const token = getCookie(c, SESSION_COOKIE)
  if (!token) return null
  const session = await findSession(deps.db, token, deps.now())
  if (!session) return null
  if (session.renewed) issueCookie(c, token, deps.secureCookies)
  return session.userId
}

/** Browsers send Origin on every POST. One from another site means a forged request. */
export const sameOrigin: MiddlewareHandler = async (c, next) => {
  const origin = c.req.header('origin')
  if (origin) {
    const host = c.req.header('x-forwarded-host') ?? c.req.header('host')
    let originHost: string | null = null
    try {
      originHost = new URL(origin).host
    } catch {
      // falls through to the refusal below
    }
    if (originHost !== host) return c.json({ error: 'bad-origin' }, 403)
  }
  await next()
}

/** Rejects requests that are not from a signed-in device. */
export function requireSession(deps: AuthDeps): MiddlewareHandler {
  return async (c, next) => {
    const userId = await currentUser(c, deps)
    if (!userId) return c.json({ error: 'signed-out' }, 401)
    c.set('userId', userId)
    await next()
  }
}

export function authRoutes(deps: AuthDeps) {
  const routes = new Hono()
  const attempts = new RateLimiter({ limit: 20, windowMs: 10 * 60_000, now: deps.now })

  routes.use('*', sameOrigin)
  routes.use('*', async (c, next) => {
    c.header('Cache-Control', 'no-store')
    await next()
  })

  routes.use(
    '/setup',
    bodyLimit({ maxSize: 4096, onError: (c) => c.json({ error: 'too-large' }, 413) }),
  )
  routes.use(
    '/login',
    bodyLimit({ maxSize: 4096, onError: (c) => c.json({ error: 'too-large' }, 413) }),
  )

  async function readJson(c: Context): Promise<Record<string, unknown> | Response> {
    if (!c.req.header('content-type')?.toLowerCase().startsWith('application/json')) {
      return c.json({ error: 'json-required' }, 415)
    }
    try {
      const body = await c.req.json()
      return typeof body === 'object' && body !== null
        ? (body as Record<string, unknown>)
        : c.json({ error: 'bad-json' }, 400)
    } catch {
      return c.json({ error: 'bad-json' }, 400)
    }
  }

  function limited(c: Context): Response | null {
    const result = attempts.hit(clientAddress(c))
    if (result.allowed) return null
    c.header('Retry-After', String(result.retryAfterSeconds))
    return c.json({ error: 'rate-limited', retryAfterSeconds: result.retryAfterSeconds }, 429)
  }

  routes.get('/status', async (c) => {
    const [anyUser] = await deps.db.select({ id: users.id }).from(users).limit(1)
    const setupRequired = !anyUser
    const signedIn = (await currentUser(c, deps)) !== null
    return c.json({ setupRequired, setupAvailable: setupRequired && !!deps.setupCode, signedIn })
  })

  routes.post('/setup', async (c) => {
    const tooMany = limited(c)
    if (tooMany) return tooMany
    const body = await readJson(c)
    if (body instanceof Response) return body

    const [existing] = await deps.db.select({ id: users.id }).from(users).limit(1)
    if (existing) return c.json({ error: 'already-set-up' }, 409)
    if (!deps.setupCode) return c.json({ error: 'setup-disabled' }, 503)
    if (!sameSecret(body.setupCode, deps.setupCode)) return c.json({ error: 'bad-code' }, 403)
    if (!isValidPin(body.pin)) return c.json({ error: 'bad-pin' }, 400)

    const pinHash = await hashPin(body.pin)
    // The lock makes sure two simultaneous setups cannot both create an account.
    const userId = await deps.db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(746100)`)
      const [again] = await tx.select({ id: users.id }).from(users).limit(1)
      if (again) return null
      const [created] = await tx.insert(users).values({ pinHash }).returning({ id: users.id })
      return created?.id ?? null
    })
    if (!userId) return c.json({ error: 'already-set-up' }, 409)

    issueCookie(c, await createSession(deps.db, userId, deps.now()), deps.secureCookies)
    return c.json({ ok: true }, 201)
  })

  routes.post('/login', async (c) => {
    const tooMany = limited(c)
    if (tooMany) return tooMany
    const body = await readJson(c)
    if (body instanceof Response) return body

    const [user] = await deps.db.select().from(users).limit(1)
    if (!user) return c.json({ error: 'setup-required' }, 409)
    if (!isValidPin(body.pin)) return c.json({ error: 'bad-pin' }, 400)

    const now = deps.now()
    if (user.lockedUntil && user.lockedUntil.getTime() > now) {
      const retryAfterSeconds = Math.ceil((user.lockedUntil.getTime() - now) / 1000)
      c.header('Retry-After', String(retryAfterSeconds))
      return c.json({ error: 'locked', retryAfterSeconds }, 429)
    }

    if (!(await verifyPin(body.pin, user.pinHash))) {
      const [updated] = await deps.db
        .update(users)
        .set({ failedAttempts: sql`${users.failedAttempts} + 1` })
        .where(eq(users.id, user.id))
        .returning({ failedAttempts: users.failedAttempts })
      const failures = updated?.failedAttempts ?? user.failedAttempts + 1
      const lock = lockoutSeconds(failures)
      if (lock > 0) {
        await deps.db
          .update(users)
          .set({ lockedUntil: new Date(now + lock * 1000) })
          .where(eq(users.id, user.id))
        c.header('Retry-After', String(lock))
        return c.json({ error: 'locked', retryAfterSeconds: lock }, 429)
      }
      return c.json({ error: 'wrong-pin', triesLeft: FREE_TRIES - failures }, 401)
    }

    await deps.db
      .update(users)
      .set({ failedAttempts: 0, lockedUntil: null })
      .where(eq(users.id, user.id))
    issueCookie(c, await createSession(deps.db, user.id, now), deps.secureCookies)
    return c.json({ ok: true })
  })

  routes.post('/logout', async (c) => {
    const token = getCookie(c, SESSION_COOKIE)
    if (token) await deleteSession(deps.db, token)
    deleteCookie(c, SESSION_COOKIE, { path: '/' })
    return c.body(null, 204)
  })

  return routes
}

export { PIN_LENGTH }
