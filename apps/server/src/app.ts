import {
  APP_NAME,
  type HealthResponse,
  parseClientMessage,
  type ServerMessage,
} from '@flexhub/shared'
import { serveStatic } from '@hono/node-server/serve-static'
import { createNodeWebSocket } from '@hono/node-ws'
import { sql } from 'drizzle-orm'
import { Hono } from 'hono'
import { secureHeaders } from 'hono/secure-headers'
import { authRoutes, requireSession } from './auth/routes'
import type { Db } from './db/types'

export interface AppConfig {
  db: Db
  /** One-time code that allows the first PIN to be set. Without it, setup is switched off. */
  setupCode?: string
  /** Mark the session cookie Secure. True whenever the app is served over HTTPS. */
  secureCookies?: boolean
  now?: () => number
  /** Absolute path to the built web app. When omitted, only the API is served. */
  webRoot?: string
}

function send(ws: { send: (data: string) => void }, message: ServerMessage) {
  ws.send(JSON.stringify(message))
}

async function databaseIsUp(db: Db): Promise<boolean> {
  try {
    await db.execute(sql`select 1`)
    return true
  } catch {
    return false
  }
}

export function createApp(config: AppConfig) {
  const auth = {
    db: config.db,
    setupCode: config.setupCode,
    secureCookies: config.secureCookies ?? true,
    now: config.now ?? Date.now,
  }
  const app = new Hono()
  const { upgradeWebSocket, injectWebSocket } = createNodeWebSocket({ app })

  app.use('*', secureHeaders())

  app.get('/health', async (c) => {
    const body: HealthResponse = {
      status: 'ok',
      app: APP_NAME,
      db: (await databaseIsUp(config.db)) ? 'up' : 'down',
    }
    c.header('Cache-Control', 'no-store')
    return c.json(body)
  })

  app.route('/api/auth', authRoutes(auth))
  // Anything else under /api is not built yet. Say so in JSON, not with the app's HTML page.
  app.all('/api/*', (c) => c.json({ error: 'not-found' }, 404))

  // Echo socket, for signed-in devices only. Task 7 replaces this with the real sync protocol.
  app.get(
    '/ws',
    requireSession(auth),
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

  if (config.webRoot) {
    const root = config.webRoot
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
