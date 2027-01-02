import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { formatHlc, type HealthResponse, type ServerMessage } from '@flexhub/shared'
import { serve } from '@hono/node-server'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { cookieFrom, PIN, postJson, SETUP_CODE, testApp } from './test-helpers'

describe('GET /health', () => {
  it('reports ok with the database up', async () => {
    const { app } = await testApp()
    const res = await app.request('/health')
    expect(res.status).toBe(200)
    expect(res.headers.get('cache-control')).toBe('no-store')
    expect((await res.json()) as HealthResponse).toEqual({ status: 'ok', app: 'FlexHub', db: 'up' })
  })

  it('stays 200 and reports db down when the database fails', async () => {
    const { app, db } = await testApp()
    const broken = new Proxy(db, {
      get(target, prop, receiver) {
        if (prop === 'execute') {
          return () => {
            throw new Error('connection refused')
          }
        }
        return Reflect.get(target, prop, receiver)
      },
    })
    const { createApp } = await import('./app')
    const down = createApp({ db: broken, secureCookies: false }).app
    const res = await down.request('/health')
    expect(res.status).toBe(200)
    expect(((await res.json()) as HealthResponse).db).toBe('down')
    expect(app).toBeDefined()
  })

  it('sends security headers', async () => {
    const { app } = await testApp()
    const res = await app.request('/health')
    expect(res.headers.get('x-content-type-options')).toBe('nosniff')
  })
})

describe('API paths', () => {
  it('answers unknown API paths with JSON, never the web app page', async () => {
    const { app } = await testApp()
    const res = await app.request('/api/nope')
    expect(res.status).toBe(404)
    expect(res.headers.get('content-type')).toContain('application/json')
  })
})

describe('headers', () => {
  it('tells the browser the page may load only its own files', async () => {
    const { app } = await testApp()
    const res = await app.request('/health')
    const policy = res.headers.get('content-security-policy') ?? ''
    expect(policy).toContain("default-src 'self'")
    expect(policy).toContain("script-src 'self'")
    expect(policy).toContain("object-src 'none'")
    expect(policy).toContain("frame-ancestors 'none'")
  })
})

describe('the sync socket', () => {
  it('refuses a handshake started by another website', async () => {
    const t = await testApp()
    const setup = await postJson(t.app, '/api/auth/setup', { pin: PIN, setupCode: SETUP_CODE })
    const cookie = cookieFrom(setup) as string
    const res = await t.app.request('/ws', {
      headers: {
        cookie,
        origin: 'https://evil.example',
        host: 'flexhub.example',
        upgrade: 'websocket',
      },
    })
    expect(res.status).toBe(403)
  })
})

describe('WebSocket /ws', () => {
  let server: ReturnType<typeof serve>
  let port: number
  let cookie: string

  beforeAll(async () => {
    const t = await testApp()
    const setup = await postJson(t.app, '/api/auth/setup', { pin: PIN, setupCode: SETUP_CODE })
    cookie = cookieFrom(setup) as string
    server = serve({ fetch: t.app.fetch, port: 0 })
    t.injectWebSocket(server)
    await new Promise<void>((resolve) => server.once('listening', () => resolve()))
    port = (server.address() as AddressInfo).port
  })

  afterAll(() => {
    server.close()
  })

  const connect = () =>
    new WebSocket(`ws://127.0.0.1:${port}/ws`, { headers: { cookie } } as unknown as string[])

  it('refuses a device that is not signed in', async () => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`)
    const outcome = await new Promise<string>((resolve) => {
      ws.addEventListener('open', () => resolve('open'), { once: true })
      ws.addEventListener('error', () => resolve('refused'), { once: true })
    })
    expect(outcome).toBe('refused')
  })

  /** Collects what the server sends, so a test can wait for the message it expects. */
  function inbox(ws: WebSocket) {
    const seen: ServerMessage[] = []
    const waiting: Array<() => void> = []
    ws.addEventListener('message', (event) => {
      seen.push(JSON.parse(String(event.data)))
      for (const wake of waiting.splice(0)) wake()
    })
    return {
      async next<T extends ServerMessage['type']>(type: T) {
        for (;;) {
          const index = seen.findIndex((m) => m.type === type)
          if (index >= 0) return seen.splice(index, 1)[0] as Extract<ServerMessage, { type: T }>
          await new Promise<void>((resolve) => waiting.push(resolve))
        }
      },
    }
  }
  const row = '10000000-0000-4000-8000-000000000001'
  const hlc = (counter: number) => formatHlc({ wall: 1795000000000, counter, node: 'dev' })
  const write = (id: string, fields: Record<string, unknown>, counter: number) => ({
    id,
    table: 'people',
    rowId: row,
    fields,
    clock: hlc(counter),
  })

  it('greets a signed-in device and answers a ping', async () => {
    const ws = connect()
    const messages = inbox(ws)
    expect(await messages.next('hello')).toEqual({ type: 'hello' })
    ws.send(JSON.stringify({ type: 'ping' }))
    expect(await messages.next('pong')).toEqual({ type: 'pong' })
    ws.close()
  })

  it('tells a device which build of the app the server has', async () => {
    const t = await testApp({ version: '1795000000000' })
    const setup = await postJson(t.app, '/api/auth/setup', { pin: PIN, setupCode: SETUP_CODE })
    const withVersion = serve({ fetch: t.app.fetch, port: 0 })
    t.injectWebSocket(withVersion)
    await new Promise<void>((resolve) => withVersion.once('listening', () => resolve()))
    const where = (withVersion.address() as AddressInfo).port
    const ws = new WebSocket(`ws://127.0.0.1:${where}/ws`, {
      headers: { cookie: cookieFrom(setup) as string },
    } as unknown as string[])
    expect(await inbox(ws).next('hello')).toEqual({ type: 'hello', version: '1795000000000' })
    ws.close()
    withVersion.close()
  })

  it('ignores malformed messages and keeps the connection usable', async () => {
    const ws = connect()
    const messages = inbox(ws)
    await messages.next('hello')
    ws.send('not json')
    ws.send(JSON.stringify({ type: 'push', mutations: [{ nonsense: true }] }))
    ws.send(JSON.stringify({ type: 'ping' }))
    expect(await messages.next('pong')).toEqual({ type: 'pong' })
    ws.close()
  })

  it('takes a write from one device and shows it to another, live and on catch-up', async () => {
    const first = connect()
    const second = connect()
    const a = inbox(first)
    const b = inbox(second)
    await a.next('hello')
    await b.next('hello')
    first.send(
      JSON.stringify({
        type: 'push',
        mutations: [write('m1', { gridName: 'Doe, Jane', preferredName: 'Jay' }, 1)],
      }),
    )
    expect(await a.next('ack')).toEqual({ type: 'ack', applied: ['m1'], rejected: [], failed: [] })
    const live = await b.next('changes')
    expect(live.changes[0]?.row).toMatchObject({
      id: row,
      gridName: 'Doe, Jane',
      preferredName: 'Jay',
    })
    expect(live.live).toBe(true)
    // A device that was away asks for everything after what it has.
    const late = connect()
    const c = inbox(late)
    await c.next('hello')
    late.send(JSON.stringify({ type: 'sync', since: 0, mutations: [] }))
    const caughtUp = await c.next('changes')
    expect(caughtUp.changes).toHaveLength(1)
    expect(caughtUp.upTo).toBe(caughtUp.changes[0]?.seq)
    late.send(JSON.stringify({ type: 'sync', since: caughtUp.upTo, mutations: [] }))
    expect((await c.next('changes')).changes).toEqual([])
    for (const ws of [first, second, late]) ws.close()
  })
})
describe('static web app', () => {
  let root: string

  beforeAll(() => {
    root = mkdtempSync(join(tmpdir(), 'flexhub-web-'))
    mkdirSync(join(root, 'assets'))
    writeFileSync(join(root, 'index.html'), '<!doctype html><title>FlexHub</title>')
    writeFileSync(join(root, 'assets', 'app-abc123.js'), 'console.log(1)')
  })

  afterAll(() => {
    rmSync(root, { recursive: true, force: true })
  })

  it('serves index.html at the root without caching it', async () => {
    const { app } = await testApp({ webRoot: root })
    const res = await app.request('/')
    expect(res.status).toBe(200)
    expect(await res.text()).toContain('FlexHub')
    expect(res.headers.get('cache-control')).toBe('no-cache')
  })

  it('serves fingerprinted assets with a long immutable cache', async () => {
    const { app } = await testApp({ webRoot: root })
    const res = await app.request('/assets/app-abc123.js')
    expect(res.status).toBe(200)
    expect(res.headers.get('cache-control')).toBe('public, max-age=31536000, immutable')
  })

  it('falls back to index.html for client-side routes', async () => {
    const { app } = await testApp({ webRoot: root })
    const res = await app.request('/schedule/today')
    expect(res.status).toBe(200)
    expect(await res.text()).toContain('FlexHub')
  })

  it('returns 404 for missing files', async () => {
    const { app } = await testApp({ webRoot: root })
    expect((await app.request('/assets/missing.js')).status).toBe(404)
  })

  it('redirects the legacy /favicon.ico to the SVG mark instead of a 404', async () => {
    const { app } = await testApp({ webRoot: root })
    const res = await app.request('/favicon.ico')
    expect(res.status).toBe(301)
    expect(res.headers.get('location')).toBe('/favicon.svg')
  })

  it('does not let /health fall through to the web app', async () => {
    const { app } = await testApp({ webRoot: root })
    const res = await app.request('/health')
    expect(res.headers.get('content-type')).toContain('application/json')
  })
})
