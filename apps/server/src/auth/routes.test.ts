import { describe, expect, it } from 'vitest'
import { cookieFrom, jsonOf, PIN, postJson, SETUP_CODE, testApp } from '../test-helpers'

const DAY = 24 * 60 * 60 * 1000

async function signedUp() {
  const t = await testApp()
  const response = await postJson(t.app, '/api/auth/setup', { pin: PIN, setupCode: SETUP_CODE })
  return { ...t, response, cookie: cookieFrom(response) as string }
}

describe('GET /api/auth/status', () => {
  it('says setup is needed before anyone has set a PIN', async () => {
    const { app } = await testApp()
    const res = await app.request('/api/auth/status')
    expect(res.status).toBe(200)
    expect(res.headers.get('cache-control')).toBe('no-store')
    expect(await jsonOf(res)).toEqual({
      setupRequired: true,
      setupAvailable: true,
      signedIn: false,
    })
  })

  it('says setup is not available when the server has no setup code', async () => {
    const { app } = await testApp({ setupCode: undefined })
    expect(await jsonOf(await app.request('/api/auth/status'))).toEqual({
      setupRequired: true,
      setupAvailable: false,
      signedIn: false,
    })
  })

  it('is signed in with the session cookie', async () => {
    const { app, cookie } = await signedUp()
    const res = await app.request('/api/auth/status', { headers: { cookie } })
    expect(await jsonOf(res)).toEqual({
      setupRequired: false,
      setupAvailable: false,
      signedIn: true,
    })
  })

  it('treats a made-up cookie as signed out', async () => {
    const { app } = await signedUp()
    const res = await app.request('/api/auth/status', {
      headers: { cookie: 'fh_session=not-a-real-token' },
    })
    expect(await jsonOf(res)).toMatchObject({ signedIn: false, setupRequired: false })
  })
})

describe('POST /api/auth/setup', () => {
  it('creates the account and signs in, with a safe cookie', async () => {
    const { response } = await signedUp()
    expect(response.status).toBe(201)
    const setCookie = response.headers.get('set-cookie') as string
    expect(setCookie).toMatch(/^fh_session=[A-Za-z0-9_-]{40,}/)
    expect(setCookie).toContain('HttpOnly')
    expect(setCookie).toContain('SameSite=Strict')
    expect(setCookie).toContain('Path=/')
    expect(setCookie).toContain(`Max-Age=${90 * 24 * 60 * 60}`)
    expect(setCookie).not.toContain('Secure')
  })

  it('marks the cookie Secure when the server runs over HTTPS', async () => {
    const t = await testApp({ secureCookies: true })
    const response = await postJson(t.app, '/api/auth/setup', { pin: PIN, setupCode: SETUP_CODE })
    expect(response.headers.get('set-cookie')).toContain('Secure')
  })

  it('refuses without the setup code', async () => {
    const { app } = await testApp()
    const res = await postJson(app, '/api/auth/setup', { pin: PIN, setupCode: 'guess' })
    expect(res.status).toBe(403)
    expect(await jsonOf(res)).toEqual({ error: 'bad-code' })
    expect(res.headers.get('set-cookie')).toBeNull()
  })

  it('is switched off when the server has no setup code', async () => {
    const { app } = await testApp({ setupCode: undefined })
    const res = await postJson(app, '/api/auth/setup', { pin: PIN, setupCode: 'anything' })
    expect(res.status).toBe(503)
    expect(await jsonOf(res)).toEqual({ error: 'setup-disabled' })
  })

  it('needs a six-digit PIN', async () => {
    const { app } = await testApp()
    for (const pin of ['12345', '1234567', 'abcdef', '', 123456]) {
      const res = await postJson(app, '/api/auth/setup', { pin, setupCode: SETUP_CODE })
      expect(res.status, JSON.stringify(pin)).toBe(400)
      expect(await jsonOf(res)).toEqual({ error: 'bad-pin' })
    }
  })

  it('only works once', async () => {
    const { app } = await signedUp()
    const again = await postJson(app, '/api/auth/setup', { pin: '111111', setupCode: SETUP_CODE })
    expect(again.status).toBe(409)
    expect(await jsonOf(again)).toEqual({ error: 'already-set-up' })
  })

  it('stores a hash, never the PIN', async () => {
    const { db } = await signedUp()
    const { users } = await import('../db/schema')
    const [user] = await db.select().from(users)
    expect(user?.pinHash.startsWith('scrypt$')).toBe(true)
    expect(user?.pinHash).not.toContain(PIN)
  })
})

describe('POST /api/auth/login', () => {
  async function loginReady() {
    const t = await signedUp()
    return t
  }

  it('signs in with the right PIN', async () => {
    const { app } = await loginReady()
    const res = await postJson(app, '/api/auth/login', { pin: PIN })
    expect(res.status).toBe(200)
    const cookie = cookieFrom(res) as string
    expect(cookie).toBeTruthy()
    const status = await jsonOf(await app.request('/api/auth/status', { headers: { cookie } }))
    expect(status.signedIn).toBe(true)
  })

  it('says it needs setup first when no account exists', async () => {
    const { app } = await testApp()
    const res = await postJson(app, '/api/auth/login', { pin: PIN })
    expect(res.status).toBe(409)
    expect(await jsonOf(res)).toEqual({ error: 'setup-required' })
  })

  it('rejects a wrong PIN and says how many tries are left before a lockout', async () => {
    const { app } = await loginReady()
    const first = await postJson(app, '/api/auth/login', { pin: '000000' })
    expect(first.status).toBe(401)
    expect(await jsonOf(first)).toEqual({ error: 'wrong-pin', triesLeft: 4 })
    expect(first.headers.get('set-cookie')).toBeNull()
    const second = await postJson(app, '/api/auth/login', { pin: '000001' })
    expect(await jsonOf(second)).toEqual({ error: 'wrong-pin', triesLeft: 3 })
  })

  it('locks out after five wrong tries, even for the right PIN, and then lets you back in', async () => {
    const { app, clock } = await loginReady()
    for (let i = 0; i < 4; i++) await postJson(app, '/api/auth/login', { pin: '000000' })
    const fifth = await postJson(app, '/api/auth/login', { pin: '000000' })
    expect(fifth.status).toBe(429)
    expect(await jsonOf(fifth)).toEqual({ error: 'locked', retryAfterSeconds: 60 })
    expect(fifth.headers.get('retry-after')).toBe('60')

    const blocked = await postJson(app, '/api/auth/login', { pin: PIN })
    expect(blocked.status).toBe(429)
    expect(blocked.headers.get('set-cookie')).toBeNull()

    clock.advance(30_000)
    const stillBlocked = await postJson(app, '/api/auth/login', { pin: PIN })
    expect(stillBlocked.status).toBe(429)
    expect(await jsonOf(stillBlocked)).toEqual({ error: 'locked', retryAfterSeconds: 30 })

    clock.advance(31_000)
    expect((await postJson(app, '/api/auth/login', { pin: PIN })).status).toBe(200)
  })

  it('locks longer after each further wrong try', async () => {
    const { app, clock } = await loginReady()
    for (let i = 0; i < 5; i++) await postJson(app, '/api/auth/login', { pin: '000000' })
    clock.advance(61_000)
    const sixth = await postJson(app, '/api/auth/login', { pin: '000000' })
    expect(await jsonOf(sixth)).toEqual({ error: 'locked', retryAfterSeconds: 300 })
  })

  it('forgets earlier wrong tries after a successful sign-in', async () => {
    const { app } = await loginReady()
    for (let i = 0; i < 3; i++) await postJson(app, '/api/auth/login', { pin: '000000' })
    expect((await postJson(app, '/api/auth/login', { pin: PIN })).status).toBe(200)
    const next = await postJson(app, '/api/auth/login', { pin: '000000' })
    expect(await jsonOf(next)).toEqual({ error: 'wrong-pin', triesLeft: 4 })
  })

  it('rejects a malformed PIN without counting it as a wrong try', async () => {
    const { app } = await loginReady()
    expect((await postJson(app, '/api/auth/login', { pin: 'abc' })).status).toBe(400)
    const real = await postJson(app, '/api/auth/login', { pin: '000000' })
    expect(await jsonOf(real)).toEqual({ error: 'wrong-pin', triesLeft: 4 })
  })

  it('refuses a request that is not JSON', async () => {
    const { app } = await loginReady()
    const res = await app.request('/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'text/plain', 'x-real-ip': '203.0.113.7' },
      body: `pin=${PIN}`,
    })
    expect(res.status).toBe(415)
  })

  it('refuses broken JSON', async () => {
    const { app } = await loginReady()
    const res = await app.request('/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-real-ip': '203.0.113.7' },
      body: '{not json',
    })
    expect(res.status).toBe(400)
  })
})

describe('abuse protection', () => {
  it('rejects a sign-in sent from another website', async () => {
    const { app } = await signedUp()
    const res = await postJson(
      app,
      '/api/auth/login',
      { pin: PIN },
      { origin: 'https://evil.example', host: 'flexhub.example' },
    )
    expect(res.status).toBe(403)
    expect(res.headers.get('set-cookie')).toBeNull()
  })

  it('accepts a request whose origin matches the host', async () => {
    const { app } = await signedUp()
    const res = await postJson(
      app,
      '/api/auth/login',
      { pin: PIN },
      { origin: 'https://flexhub.example', host: 'flexhub.example' },
    )
    expect(res.status).toBe(200)
  })

  it('limits attempts per address, whatever the PIN', async () => {
    const { app } = await signedUp()
    const attempt = () =>
      postJson(
        app,
        '/api/auth/setup',
        { pin: PIN, setupCode: 'wrong' },
        { 'x-real-ip': '198.51.100.9' },
      )
    for (let i = 0; i < 20; i++) expect((await attempt()).status).toBe(409) // already set up
    const limited = await attempt()
    expect(limited.status).toBe(429)
    expect(Number(limited.headers.get('retry-after'))).toBeGreaterThan(0)
    // A different address is unaffected.
    const other = await postJson(
      app,
      '/api/auth/login',
      { pin: PIN },
      { 'x-real-ip': '198.51.100.10' },
    )
    expect(other.status).toBe(200)
  })

  it('compares the setup code without leaking its length through errors', async () => {
    const { app } = await testApp()
    const short = await postJson(app, '/api/auth/setup', { pin: PIN, setupCode: 'x' })
    const long = await postJson(app, '/api/auth/setup', { pin: PIN, setupCode: 'x'.repeat(500) })
    expect(short.status).toBe(403)
    expect(long.status).toBe(403)
    expect(await jsonOf(short)).toEqual(await jsonOf(long))
  })
})

describe('sessions', () => {
  it('signs out by ending the session on the server and clearing the cookie', async () => {
    const { app, cookie } = await signedUp()
    const res = await postJson(app, '/api/auth/logout', {}, { cookie })
    expect(res.status).toBe(204)
    expect(res.headers.get('set-cookie')).toMatch(/fh_session=;|Max-Age=0/)
    const status = await jsonOf(await app.request('/api/auth/status', { headers: { cookie } }))
    expect(status.signedIn).toBe(false)
  })

  it('expires after 90 days without use', async () => {
    const { app, cookie, clock } = await signedUp()
    clock.advance(89 * DAY)
    // Not checked in between: an unused session is simply gone after 90 days.
    const early = new Date(clock.now())
    expect(early.getTime()).toBeLessThan(Date.UTC(2027, 2, 6))
    clock.advance(2 * DAY)
    expect(
      (await jsonOf(await app.request('/api/auth/status', { headers: { cookie } }))).signedIn,
    ).toBe(false)
  })

  it('is extended when used, and the cookie is reissued so the browser keeps it too', async () => {
    const { app, cookie, clock } = await signedUp()
    clock.advance(89 * DAY)
    const used = await app.request('/api/auth/status', { headers: { cookie } })
    expect((await jsonOf(used)).signedIn).toBe(true)
    expect(used.headers.get('set-cookie')).toContain(`Max-Age=${90 * 24 * 60 * 60}`)
    clock.advance(2 * DAY)
    expect(
      (await jsonOf(await app.request('/api/auth/status', { headers: { cookie } }))).signedIn,
    ).toBe(true)
  })

  it('stays signed in for as long as the app keeps being used', async () => {
    const { app, cookie, clock } = await signedUp()
    for (let month = 0; month < 6; month++) {
      clock.advance(45 * DAY)
      const status = await jsonOf(await app.request('/api/auth/status', { headers: { cookie } }))
      expect(status.signedIn, `month ${month}`).toBe(true)
    }
  })

  it('keeps the live connection for signed-in devices only', async () => {
    const { app, cookie } = await signedUp()
    const anonymous = await app.request('/ws')
    expect(anonymous.status).toBe(401)
    const signedIn = await app.request('/ws', { headers: { cookie } })
    expect(signedIn.status).not.toBe(401)
  })

  it('keeps raw session tokens out of the database', async () => {
    const { db, cookie } = await signedUp()
    const { sessions } = await import('../db/schema')
    const rows = await db.select().from(sessions)
    const token = cookie.replace('fh_session=', '')
    expect(rows).toHaveLength(1)
    expect(rows[0]?.tokenHash).not.toBe(token)
    expect(rows[0]?.tokenHash).toMatch(/^[0-9a-f]{64}$/)
  })

  it('does not leak the PIN hash in any response', async () => {
    const { app, cookie } = await signedUp()
    const bodies = [
      await (await app.request('/api/auth/status', { headers: { cookie } })).text(),
      await (await postJson(app, '/api/auth/login', { pin: '000000' })).text(),
    ]
    for (const body of bodies) expect(body).not.toContain('scrypt')
  })
})
