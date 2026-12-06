export interface RateLimiterOptions {
  /** How many requests one key may make within the window. */
  limit: number
  windowMs: number
  now?: () => number
}

export type RateResult = { allowed: true } | { allowed: false; retryAfterSeconds: number }

/**
 * A sliding-window counter per key, kept in memory. It protects sign-in from a flood of tries
 * from one address. A restart resets it, which is fine: the PIN lockout lives in the database.
 */
export class RateLimiter {
  private readonly hits = new Map<string, number[]>()
  private lastSweep = 0
  private readonly limit: number
  private readonly windowMs: number
  private readonly now: () => number

  constructor(options: RateLimiterOptions) {
    this.limit = options.limit
    this.windowMs = options.windowMs
    this.now = options.now ?? Date.now
    this.lastSweep = this.now()
  }

  hit(key: string): RateResult {
    const now = this.now()
    this.sweep(now)

    const recent = (this.hits.get(key) ?? []).filter((t) => now - t < this.windowMs)
    if (recent.length >= this.limit) {
      this.hits.set(key, recent)
      const oldest = recent[0] as number
      return {
        allowed: false,
        retryAfterSeconds: Math.max(1, Math.ceil((oldest + this.windowMs - now) / 1000)),
      }
    }
    recent.push(now)
    this.hits.set(key, recent)
    return { allowed: true }
  }

  /** How many keys are being tracked. For tests. */
  size(): number {
    return this.hits.size
  }

  /** Drops keys with nothing inside the window, at most once per window. */
  private sweep(now: number) {
    if (now - this.lastSweep < this.windowMs) return
    this.lastSweep = now
    for (const [key, times] of this.hits) {
      if (times.every((t) => now - t >= this.windowMs)) this.hits.delete(key)
    }
  }
}
