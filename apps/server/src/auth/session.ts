import { createHash, randomBytes } from 'node:crypto'
import { and, eq, gt } from 'drizzle-orm'
import { sessions } from '../db/schema'
import type { Db } from '../db/types'

export const SESSION_COOKIE = 'fh_session'
export const SESSION_DAYS = 90
export const SESSION_MAX_AGE_SECONDS = SESSION_DAYS * 24 * 60 * 60
const DAY_MS = 24 * 60 * 60 * 1000

/** Only a hash of the token is stored, so a copy of the database cannot be used to sign in. */
export const hashToken = (token: string): string => createHash('sha256').update(token).digest('hex')

const expiryFrom = (now: number) => new Date(now + SESSION_DAYS * DAY_MS)

export async function createSession(db: Db, userId: string, now: number): Promise<string> {
  const token = randomBytes(32).toString('base64url')
  await db.insert(sessions).values({
    tokenHash: hashToken(token),
    userId,
    createdAt: new Date(now),
    lastSeenAt: new Date(now),
    expiresAt: expiryFrom(now),
  })
  return token
}

export interface ActiveSession {
  userId: string
  /** True when the session was just extended, so the cookie should be reissued. */
  renewed: boolean
}

/**
 * Finds a live session. A session that is used stays alive: once a day it is extended another
 * 90 days, and the caller reissues the cookie so the browser keeps it too.
 */
export async function findSession(
  db: Db,
  token: string,
  now: number,
): Promise<ActiveSession | null> {
  const hash = hashToken(token)
  const [row] = await db
    .select()
    .from(sessions)
    .where(and(eq(sessions.tokenHash, hash), gt(sessions.expiresAt, new Date(now))))
    .limit(1)
  if (!row) return null

  if (now - row.lastSeenAt.getTime() < DAY_MS) return { userId: row.userId, renewed: false }
  await db
    .update(sessions)
    .set({ lastSeenAt: new Date(now), expiresAt: expiryFrom(now) })
    .where(eq(sessions.tokenHash, hash))
  return { userId: row.userId, renewed: true }
}

export async function deleteSession(db: Db, token: string): Promise<void> {
  await db.delete(sessions).where(eq(sessions.tokenHash, hashToken(token)))
}
