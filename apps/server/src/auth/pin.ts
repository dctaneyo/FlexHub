import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto'

/**
 * PINs are six digits. That is small, so it is protected by a slow hash, a lockout that grows
 * with every wrong try, and a per-address rate limit (see routes.ts).
 */
export const PIN_LENGTH = 6

export const isValidPin = (value: unknown): value is string =>
  typeof value === 'string' && /^[0-9]{6}$/.test(value)

// scrypt cost. Stored inside every hash, so these can be raised later without locking anyone out.
const N = 2 ** 15
const R = 8
const P = 1
const KEY_LENGTH = 32
const SALT_LENGTH = 16
// scrypt needs 128 * N * R bytes (32 MiB at these settings); allow some headroom.
const MAX_MEMORY = 128 * N * R * 2

function derive(pin: string, salt: Buffer, n: number, r: number, p: number, keyLength: number) {
  return new Promise<Buffer>((resolve, reject) => {
    scrypt(
      pin,
      salt,
      keyLength,
      { N: n, r, p, maxmem: Math.max(MAX_MEMORY, 128 * n * r * 2) },
      (error, key) => {
        if (error) reject(error)
        else resolve(key)
      },
    )
  })
}

/** Returns `scrypt$N$r$p$salt$key` with the salt and key in base64url. */
export async function hashPin(pin: string): Promise<string> {
  const salt = randomBytes(SALT_LENGTH)
  const key = await derive(pin, salt, N, R, P, KEY_LENGTH)
  return ['scrypt', N, R, P, salt.toString('base64url'), key.toString('base64url')].join('$')
}

/** Compares in constant time. Anything malformed simply does not match. */
export async function verifyPin(pin: string, stored: string): Promise<boolean> {
  const [scheme, n, r, p, salt, key] = stored.split('$')
  if (scheme !== 'scrypt' || !n || !r || !p || !salt || !key) return false
  const [cost, block, parallel] = [Number(n), Number(r), Number(p)]
  if (![cost, block, parallel].every((v) => Number.isInteger(v) && v > 0)) return false
  try {
    const expected = Buffer.from(key, 'base64url')
    if (expected.length === 0) return false
    const actual = await derive(
      pin,
      Buffer.from(salt, 'base64url'),
      cost,
      block,
      parallel,
      expected.length,
    )
    return actual.length === expected.length && timingSafeEqual(actual, expected)
  } catch {
    return false
  }
}

/**
 * How long to refuse sign-in after this many wrong tries in a row.
 * Four free tries, then 1 minute, 5 minutes, 15 minutes, and an hour from then on.
 */
export function lockoutSeconds(failures: number): number {
  if (failures < 5) return 0
  const steps = [60, 300, 900, 3600]
  return steps[Math.min(failures - 5, steps.length - 1)] as number
}
