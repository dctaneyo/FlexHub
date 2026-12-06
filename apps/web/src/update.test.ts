import { describe, expect, it, vi } from 'vitest'
import { isNewer, onNewerServer, serverVersionSeen } from './update'

describe('isNewer', () => {
  it('is true only when the server’s build is a later one', () => {
    expect(isNewer('1795000002000', '1795000001000')).toBe(true)
    expect(isNewer('1795000001000', '1795000001000')).toBe(false)
    // During a rollout an old server can still answer. A new page must not call itself stale.
    expect(isNewer('1795000000000', '1795000001000')).toBe(false)
  })
  it('ignores a missing or odd version', () => {
    expect(isNewer(undefined, '1795000001000')).toBe(false)
    expect(isNewer('abc', '1795000001000')).toBe(false)
    expect(isNewer('1795000002000', 'dev')).toBe(false)
  })
})

describe('serverVersionSeen', () => {
  it('tells the listener only about a newer build, and stops after it is removed', () => {
    const seen = vi.fn()
    const off = onNewerServer(seen)
    serverVersionSeen(undefined)
    serverVersionSeen('1')
    expect(seen).not.toHaveBeenCalled()
    serverVersionSeen(String(Number(__BUILD_ID__) + 1000))
    expect(seen).toHaveBeenCalledTimes(1)
    off()
    serverVersionSeen(String(Number(__BUILD_ID__) + 1000))
    expect(seen).toHaveBeenCalledTimes(1)
  })
})
