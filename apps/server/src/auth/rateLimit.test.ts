import { describe, expect, it } from 'vitest'
import { RateLimiter } from './rateLimit'

describe('RateLimiter', () => {
  const minute = 60_000

  it('allows up to the limit within the window, then refuses', () => {
    const now = 0
    const limiter = new RateLimiter({ limit: 3, windowMs: minute, now: () => now })
    expect(limiter.hit('a')).toEqual({ allowed: true })
    expect(limiter.hit('a')).toEqual({ allowed: true })
    expect(limiter.hit('a')).toEqual({ allowed: true })
    expect(limiter.hit('a')).toEqual({ allowed: false, retryAfterSeconds: 60 })
  })

  it('counts each key separately', () => {
    const limiter = new RateLimiter({ limit: 1, windowMs: minute, now: () => 0 })
    expect(limiter.hit('a').allowed).toBe(true)
    expect(limiter.hit('b').allowed).toBe(true)
    expect(limiter.hit('a').allowed).toBe(false)
  })

  it('lets a key back in once the window has passed', () => {
    let now = 0
    const limiter = new RateLimiter({ limit: 1, windowMs: minute, now: () => now })
    limiter.hit('a')
    expect(limiter.hit('a').allowed).toBe(false)
    now = minute + 1
    expect(limiter.hit('a').allowed).toBe(true)
  })

  it('says how long until a slot frees up', () => {
    let now = 0
    const limiter = new RateLimiter({ limit: 2, windowMs: minute, now: () => now })
    limiter.hit('a')
    now = 20_000
    limiter.hit('a')
    now = 30_000
    // The first hit expires at 60s, so a slot frees up in 30s.
    expect(limiter.hit('a')).toEqual({ allowed: false, retryAfterSeconds: 30 })
  })

  it('does not count refused attempts against the window', () => {
    let now = 0
    const limiter = new RateLimiter({ limit: 1, windowMs: minute, now: () => now })
    limiter.hit('a')
    for (let i = 0; i < 50; i++) limiter.hit('a')
    now = minute + 1
    expect(limiter.hit('a').allowed).toBe(true)
  })

  it('forgets idle keys so memory does not grow forever', () => {
    let now = 0
    const limiter = new RateLimiter({ limit: 5, windowMs: minute, now: () => now })
    for (let i = 0; i < 100; i++) limiter.hit(`ip-${i}`)
    expect(limiter.size()).toBe(100)
    now = minute * 3
    limiter.hit('fresh')
    expect(limiter.size()).toBe(1)
  })
})
