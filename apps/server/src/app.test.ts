import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { HealthResponse, ServerMessage } from '@flexhub/shared'
import { serve } from '@hono/node-server'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createApp } from './app'

describe('GET /health', () => {
  it('reports ok with the database up', async () => {
    const { app } = createApp({ checkDb: async () => true })
    const res = await app.request('/health')
    expect(res.status).toBe(200)
    expect(res.headers.get('cache-control')).toBe('no-store')
    expect((await res.json()) as HealthResponse).toEqual({ status: 'ok', app: 'FlexHub', db: 'up' })
  })

  it('stays 200 and reports db down when the database check fails', async () => {
    const { app } = createApp({
      checkDb: async () => {
        throw new Error('connection refused')
      },
    })
    const res = await app.request('/health')
    expect(res.status).toBe(200)
    expect(((await res.json()) as HealthResponse).db).toBe('down')
  })

  it('sends security headers', async () => {
    const { app } = createApp({ checkDb: async () => true })
    const res = await app.request('/health')
    expect(res.headers.get('x-content-type-options')).toBe('nosniff')
  })
})

describe('WebSocket /ws', () => {
  let server: ReturnType<typeof serve>
  let port: number

  beforeAll(async () => {
    const { app, injectWebSocket } = createApp({ checkDb: async () => true })
    server = serve({ fetch: app.fetch, port: 0 })
    injectWebSocket(server)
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

  it('greets on connect and echoes messages', async () => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`)
    const hello = await nextMessage(ws)
    expect(hello).toEqual({ type: 'hello' })

    const reply = nextMessage(ws)
    ws.send(JSON.stringify({ type: 'echo', payload: 'ping' }))
    expect(await reply).toEqual({ type: 'echo', payload: 'ping' })
    ws.close()
  })

  it('ignores malformed messages and keeps the connection usable', async () => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`)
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
    const { app } = createApp({ checkDb: async () => true, webRoot: root })
    const res = await app.request('/')
    expect(res.status).toBe(200)
    expect(await res.text()).toContain('FlexHub')
    expect(res.headers.get('cache-control')).toBe('no-cache')
  })

  it('serves fingerprinted assets with a long immutable cache', async () => {
    const { app } = createApp({ checkDb: async () => true, webRoot: root })
    const res = await app.request('/assets/app-abc123.js')
    expect(res.status).toBe(200)
    expect(res.headers.get('cache-control')).toBe('public, max-age=31536000, immutable')
  })

  it('falls back to index.html for client-side routes', async () => {
    const { app } = createApp({ checkDb: async () => true, webRoot: root })
    const res = await app.request('/schedule/today')
    expect(res.status).toBe(200)
    expect(await res.text()).toContain('FlexHub')
  })

  it('returns 404 for missing files and unknown API paths', async () => {
    const { app } = createApp({ checkDb: async () => true, webRoot: root })
    expect((await app.request('/assets/missing.js')).status).toBe(404)
    expect((await app.request('/api/nope')).status).toBe(404)
  })

  it('redirects the legacy /favicon.ico to the SVG mark instead of a 404', async () => {
    const { app } = createApp({ checkDb: async () => true, webRoot: root })
    const res = await app.request('/favicon.ico')
    expect(res.status).toBe(301)
    expect(res.headers.get('location')).toBe('/favicon.svg')
  })

  it('does not let /health or /ws fall through to the web app', async () => {
    const { app } = createApp({ checkDb: async () => true, webRoot: root })
    const res = await app.request('/health')
    expect(res.headers.get('content-type')).toContain('application/json')
  })
})
