// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createAuthClient, formatWait, SIGNED_IN_KEY } from './client'

function reply(status: number, body: unknown = {}) {
  return new Response(status === 204 ? null : JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

function setup(responder: (url: string, init?: RequestInit) => Response | Promise<Response>) {
  const fetchFn = vi.fn(async (url: string, init?: RequestInit) => responder(url, init))
  return {
    client: createAuthClient({ fetch: fetchFn as unknown as typeof fetch, storage: localStorage }),
    fetchFn,
  }
}

beforeEach(() => localStorage.clear())

describe('status', () => {
  it('reports what the server says, and remembers a signed-in device', async () => {
    const { client } = setup(() =>
      reply(200, { setupRequired: false, setupAvailable: false, signedIn: true }),
    )
    expect(await client.status()).toEqual({
      kind: 'known',
      setupRequired: false,
      setupAvailable: false,
      signedIn: true,
    })
    expect(localStorage.getItem(SIGNED_IN_KEY)).toBe('1')
  })

  it('forgets the device when the server says it is signed out', async () => {
    localStorage.setItem(SIGNED_IN_KEY, '1')
    const { client } = setup(() =>
      reply(200, { setupRequired: false, setupAvailable: false, signedIn: false }),
    )
    await client.status()
    expect(localStorage.getItem(SIGNED_IN_KEY)).toBeNull()
  })

  it('says it is unreachable, and keeps the signed-in flag, when there is no connection', async () => {
    localStorage.setItem(SIGNED_IN_KEY, '1')
    const { client } = setup(() => {
      throw new TypeError('Failed to fetch')
    })
    expect(await client.status()).toEqual({ kind: 'unreachable' })
    expect(localStorage.getItem(SIGNED_IN_KEY)).toBe('1')
  })

  it('treats a server error as unreachable, not as signed out', async () => {
    localStorage.setItem(SIGNED_IN_KEY, '1')
    const { client } = setup(() => reply(503, {}))
    expect(await client.status()).toEqual({ kind: 'unreachable' })
    expect(localStorage.getItem(SIGNED_IN_KEY)).toBe('1')
  })

  it('asks the server fresh every time', async () => {
    const { client, fetchFn } = setup(() =>
      reply(200, { setupRequired: false, setupAvailable: false, signedIn: false }),
    )
    await client.status()
    expect(fetchFn.mock.calls[0]?.[1]).toMatchObject({
      cache: 'no-store',
      credentials: 'same-origin',
    })
  })
})

describe('login', () => {
  it('sends the PIN as JSON and remembers the device on success', async () => {
    const { client, fetchFn } = setup(() => reply(200, { ok: true }))
    expect(await client.login('246810')).toEqual({ kind: 'signed-in' })
    expect(localStorage.getItem(SIGNED_IN_KEY)).toBe('1')
    const [url, init] = fetchFn.mock.calls[0] as [string, RequestInit]
    expect(url).toBe('/api/auth/login')
    expect(init.method).toBe('POST')
    expect((init.headers as Record<string, string>)['content-type']).toBe('application/json')
    expect(JSON.parse(init.body as string)).toEqual({ pin: '246810' })
  })

  it('reports a wrong PIN with the tries that are left', async () => {
    const { client } = setup(() => reply(401, { error: 'wrong-pin', triesLeft: 3 }))
    expect(await client.login('000000')).toEqual({ kind: 'wrong-pin', triesLeft: 3 })
    expect(localStorage.getItem(SIGNED_IN_KEY)).toBeNull()
  })

  it('reports a lockout with how long to wait', async () => {
    const { client } = setup(() => reply(429, { error: 'locked', retryAfterSeconds: 60 }))
    expect(await client.login('000000')).toEqual({ kind: 'locked', retryAfterSeconds: 60 })
  })

  it('reports being rate limited as a wait too', async () => {
    const { client } = setup(() => reply(429, { error: 'rate-limited', retryAfterSeconds: 120 }))
    expect(await client.login('000000')).toEqual({ kind: 'locked', retryAfterSeconds: 120 })
  })

  it('reports that setup comes first', async () => {
    const { client } = setup(() => reply(409, { error: 'setup-required' }))
    expect(await client.login('246810')).toEqual({ kind: 'setup-required' })
  })

  it('reports no connection instead of throwing', async () => {
    const { client } = setup(() => {
      throw new TypeError('Failed to fetch')
    })
    expect(await client.login('246810')).toEqual({ kind: 'unreachable' })
  })

  it('reports anything unexpected as a plain failure', async () => {
    const { client } = setup(() => reply(500, { error: 'boom' }))
    expect(await client.login('246810')).toEqual({ kind: 'failed' })
  })
})

describe('setup', () => {
  it('sends the setup code and PIN, and remembers the device', async () => {
    const { client, fetchFn } = setup(() => reply(201, { ok: true }))
    expect(await client.setup('code-1234567890', '246810')).toEqual({ kind: 'signed-in' })
    expect(localStorage.getItem(SIGNED_IN_KEY)).toBe('1')
    const [, init] = fetchFn.mock.calls[0] as [string, RequestInit]
    expect(JSON.parse(init.body as string)).toEqual({ setupCode: 'code-1234567890', pin: '246810' })
  })

  it('reports a wrong setup code', async () => {
    const { client } = setup(() => reply(403, { error: 'bad-code' }))
    expect(await client.setup('nope', '246810')).toEqual({ kind: 'bad-code' })
  })

  it('reports that setup is already done', async () => {
    const { client } = setup(() => reply(409, { error: 'already-set-up' }))
    expect(await client.setup('x', '246810')).toEqual({ kind: 'already-set-up' })
  })

  it('reports that setup is switched off on the server', async () => {
    const { client } = setup(() => reply(503, { error: 'setup-disabled' }))
    expect(await client.setup('x', '246810')).toEqual({ kind: 'setup-disabled' })
  })
})

describe('logout', () => {
  it('forgets the device even if the server cannot be reached', async () => {
    localStorage.setItem(SIGNED_IN_KEY, '1')
    const { client } = setup(() => {
      throw new TypeError('Failed to fetch')
    })
    await client.logout()
    expect(localStorage.getItem(SIGNED_IN_KEY)).toBeNull()
  })

  it('tells the server', async () => {
    const { client, fetchFn } = setup(() => reply(204))
    await client.logout()
    expect(fetchFn.mock.calls[0]?.[0]).toBe('/api/auth/logout')
  })
})

describe('device flag', () => {
  it('knows if this device has been signed in before', () => {
    const { client } = setup(() => reply(200))
    expect(client.remembered()).toBe(false)
    localStorage.setItem(SIGNED_IN_KEY, '1')
    expect(client.remembered()).toBe(true)
  })

  it('survives storage that throws', () => {
    const client = createAuthClient({
      fetch: (async () => reply(200)) as unknown as typeof fetch,
      storage: {
        getItem: () => {
          throw new Error('blocked')
        },
        setItem: () => {
          throw new Error('blocked')
        },
        removeItem: () => {
          throw new Error('blocked')
        },
      },
    })
    expect(client.remembered()).toBe(false)
    expect(() => client.forget()).not.toThrow()
  })
})

describe('formatWait', () => {
  it('says seconds, then minutes, then hours in plain words', () => {
    expect(formatWait(1)).toBe('1 second')
    expect(formatWait(45)).toBe('45 seconds')
    expect(formatWait(60)).toBe('1 minute')
    expect(formatWait(61)).toBe('2 minutes')
    expect(formatWait(300)).toBe('5 minutes')
    expect(formatWait(3600)).toBe('1 hour')
    expect(formatWait(5400)).toBe('2 hours')
  })

  it('never says zero', () => {
    expect(formatWait(0)).toBe('1 second')
  })
})
