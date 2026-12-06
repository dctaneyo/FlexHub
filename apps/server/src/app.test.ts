import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { HealthResponse, ServerMessage } from '@flexhub/shared'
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

  function nextMessage(ws: WebSocket): Promise<ServerMessage> {
    return new Promise((resolve, reject) => {
      ws.addEventListener('message', (event) => resolve(JSON.parse(String(event.data))), {
        once: true,
      })
      ws.addEventListener('error', () => reject(new Error('socket error')), { once: true })
    })
  }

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

  it('greets a signed-in device and echoes messages', async () => {
    const ws = connect()
    expect(await nextMessage(ws)).toEqual({ type: 'hello' })
    const reply = nextMessage(ws)
    ws.send(JSON.stringify({ type: 'echo', payload: 'ping' }))
    expect(await reply).toEqual({ type: 'echo', payload: 'ping' })
    ws.close()
  })

  it('ignores malformed messages and keeps the connection usable', async () => {
    const ws = connect()
    await nextMessage(ws)
    ws.send('not json')
    const reply = nextMessage(ws)
    ws.send(JSON.stringify({ type: 'echo', payload: 'still alive' }))
    expect(await reply).toEqual({ type: 'echo', payload: 'still alive' })
    ws.close()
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
