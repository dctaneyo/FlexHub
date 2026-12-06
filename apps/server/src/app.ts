import {
  APP_NAME,
  type HealthResponse,
  parseClientMessage,
  type ServerMessage,
} from '@flexhub/shared'
import { serveStatic } from '@hono/node-server/serve-static'
import { createNodeWebSocket } from '@hono/node-ws'
import { Hono } from 'hono'
import { secureHeaders } from 'hono/secure-headers'

export interface AppDeps {
  /** Resolves true when the database answers a trivial query. Must not throw. */
  checkDb: () => Promise<boolean>
  /** Absolute path to the built web app. When omitted, only the API is served. */
  webRoot?: string
}

function send(ws: { send: (data: string) => void }, message: ServerMessage) {
  ws.send(JSON.stringify(message))
}

export function createApp(deps: AppDeps) {
  const app = new Hono()
  const { upgradeWebSocket, injectWebSocket } = createNodeWebSocket({ app })

  app.use('*', secureHeaders())

  app.get('/health', async (c) => {
    const up = await deps.checkDb().catch(() => false)
    const body: HealthResponse = { status: 'ok', app: APP_NAME, db: up ? 'up' : 'down' }
    c.header('Cache-Control', 'no-store')
    return c.json(body)
  })

  // Echo socket. Task 7 replaces this with the real sync protocol.
  app.get(
    '/ws',
    upgradeWebSocket(() => ({
      onOpen(_event, ws) {
        send(ws, { type: 'hello' })
      },
      onMessage(event, ws) {
        const message = parseClientMessage(String(event.data))
        if (message?.type === 'echo') send(ws, { type: 'echo', payload: message.payload })
      },
    })),
  )

  if (deps.webRoot) {
    const root = deps.webRoot
    // Browsers ask for /favicon.ico on their own. Answer with the SVG mark instead of a 404.
    app.get('/favicon.ico', (c) => c.redirect('/favicon.svg', 301))
    app.use(
      '*',
      serveStatic({
        root,
        onFound: (path, c) => {
          // Vite fingerprints everything under /assets, so it can be cached for a year.
          c.header(
            'Cache-Control',
            path.includes('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
          )
        },
      }),
    )
    // Single-page app fallback for client-side routes. Missing files and API paths stay 404.
    app.get(
      '*',
      async (c, next) => {
        const last = c.req.path.split('/').pop() ?? ''
        if (c.req.path.startsWith('/api/') || last.includes('.')) return c.notFound()
        await next()
      },
      serveStatic({
        root,
        path: 'index.html',
        onFound: (_path, c) => {
          c.header('Cache-Control', 'no-cache')
        },
      }),
    )
  }

  return { app, injectWebSocket }
}
