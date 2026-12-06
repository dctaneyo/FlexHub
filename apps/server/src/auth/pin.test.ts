import { describe, expect, it } from 'vitest'
import { hashPin, isValidPin, lockoutSeconds, verifyPin } from './pin'

describe('isValidPin', () => {
  it('accepts exactly six digits', () => {
    expect(isValidPin('123456')).toBe(true)
    expect(isValidPin('000000')).toBe(true)
  })

  it('rejects anything else', () => {
    for (const bad of ['', '12345', '1234567', 'abcdef', '12 456', '12345a', ' 123456', '١٢٣٤٥٦']) {
      expect(isValidPin(bad), JSON.stringify(bad)).toBe(false)
    }
    expect(isValidPin(123456 as unknown as string)).toBe(false)
    expect(isValidPin(undefined as unknown as string)).toBe(false)
  })
})

describe('hashPin and verifyPin', () => {
  it('verifies the right PIN and rejects a wrong one', async () => {
    const hash = await hashPin('123456')
    expect(await verifyPin('123456', hash)).toBe(true)
    expect(await verifyPin('123457', hash)).toBe(false)
    expect(await verifyPin('', hash)).toBe(false)
  })

  it('never stores the PIN itself', async () => {
    const hash = await hashPin('123456')
    expect(hash).not.toContain('123456')
    expect(hash.startsWith('scrypt$')).toBe(true)
  })

  it('salts each hash, so the same PIN hashes differently', async () => {
    const [a, b] = await Promise.all([hashPin('123456'), hashPin('123456')])
    expect(a).not.toBe(b)
    expect(await verifyPin('123456', a)).toBe(true)
    expect(await verifyPin('123456', b)).toBe(true)
  })

  it('records its cost settings so they can be raised later without breaking old hashes', async () => {
    const hash = await hashPin('123456')
    const [scheme, n, r, p, salt, key] = hash.split('$')
    expect(scheme).toBe('scrypt')
    expect(Number(n)).toBeGreaterThanOrEqual(2 ** 15)
    expect(Number(r)).toBeGreaterThanOrEqual(8)
    expect(Number(p)).toBeGreaterThanOrEqual(1)
    expect(salt?.length).toBeGreaterThanOrEqual(16)
    expect(key?.length).toBeGreaterThanOrEqual(32)
  })

  it('rejects malformed stored hashes instead of throwing', async () => {
    expect(await verifyPin('123456', '')).toBe(false)
    expect(await verifyPin('123456', 'plaintext')).toBe(false)
    expect(await verifyPin('123456', 'scrypt$x$y$z$a$b')).toBe(false)
    expect(await verifyPin('123456', 'bcrypt$1$2$3$a$b')).toBe(false)
  })
})

describe('lockoutSeconds', () => {
  it('allows four wrong tries before any lockout', () => {
    for (let failures = 0; failures <= 4; failures++) expect(lockoutSeconds(failures)).toBe(0)
  })

  it('locks for longer with each failure after that', () => {
    expect(lockoutSeconds(5)).toBe(60)
    expect(lockoutSeconds(6)).toBe(300)
    expect(lockoutSeconds(7)).toBe(900)
    expect(lockoutSeconds(8)).toBe(3600)
  })

  it('never locks for more than an hour at a time', () => {
    expect(lockoutSeconds(20)).toBe(3600)
    expect(lockoutSeconds(1000)).toBe(3600)
  })
})
