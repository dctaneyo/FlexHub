import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { APP_NAME, type HealthResponse, type ServerMessage } from '@flexhub/shared'
import { serveStatic } from '@hono/node-server/serve-static'
import { createNodeWebSocket } from '@hono/node-ws'
import { sql } from 'drizzle-orm'
import { Hono } from 'hono'
import { secureHeaders } from 'hono/secure-headers'
import { authRoutes, requireSession, sameOrigin } from './auth/routes'
import type { Db } from './db/types'
import { importRoutes } from './import/routes'
import { Hub } from './sync/hub'
import { syncSession } from './sync/socket'

export interface AppConfig {
  db: Db
  /** One-time code that allows the first PIN to be set. Without it, setup is switched off. */
  setupCode?: string
  /** Reads grid photos with a vision model. When omitted, photo import reports that it is off. */
  gridReader?: { apiKey: string; model: string; fetchImpl?: typeof fetch }
  /** Mark the session cookie Secure. True whenever the app is served over HTTPS. */
  secureCookies?: boolean
  now?: () => number
  /** The build of the web app being served. Read from the web root when not given. */
  version?: string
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

/** The id the web build wrote to version.json, or undefined when running without a build. */
function readVersion(webRoot: string | undefined): string | undefined {
  if (!webRoot) return undefined
  try {
    const id = (JSON.parse(readFileSync(join(webRoot, 'version.json'), 'utf8')) as { id?: unknown })
      .id
    return typeof id === 'string' ? id : undefined
  } catch {
    return undefined
  }
}

export function createApp(config: AppConfig) {
  const version = config.version ?? readVersion(config.webRoot)
  const auth = {
    db: config.db,
    setupCode: config.setupCode,
    secureCookies: config.secureCookies ?? true,
    now: config.now ?? Date.now,
  }
  const app = new Hono()
  const { upgradeWebSocket, injectWebSocket } = createNodeWebSocket({ app })

  app.use(
    '*',
    secureHeaders({
      // The app loads only its own files: no third-party scripts, no frames, no plugins. Inline
      // styles are allowed because React writes a few as element styles.
      contentSecurityPolicy: {
        defaultSrc: ["'self'"],
        baseUri: ["'self'"],
        objectSrc: ["'none'"],
        frameAncestors: ["'none'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:', 'blob:'],
        fontSrc: ["'self'"],
        connectSrc: ["'self'"],
        workerSrc: ["'self'"],
        formAction: ["'self'"],
      },
    }),
  )

  // What happened, for reading back in the deploy's logs. The health check and the static files
  // are left out: they are every other line and say nothing.
  app.use('*', async (c, next) => {
    const started = Date.now()
    await next()
    const path = c.req.path
    if (path === '/health' || path.startsWith('/assets/')) return
    if (c.res.status < 400 && !path.startsWith('/api/') && path !== '/ws') return
    console.log(
      JSON.stringify({
        at: new Date().toISOString(),
        method: c.req.method,
        path,
        status: c.res.status,
        ms: Date.now() - started,
      }),
    )
  })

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
  app.route('/api/import', importRoutes({ ...auth, reader: config.gridReader }))
  // Anything else under /api is not built yet. Say so in JSON, not with the app's HTML page.
  app.all('/api/*', (c) => c.json({ error: 'not-found' }, 404))

  // The sync socket, for signed-in devices only. The session cookie is checked once, on upgrade.
  const hub = new Hub()
  app.get(
    '/ws',
    // A socket carries the same cookie as any other request, so it is checked the same way.
    sameOrigin,
    requireSession(auth),
    upgradeWebSocket((c) => {
      const userId = c.get('userId') as string
      let session: ReturnType<typeof syncSession> | undefined
      return {
        onOpen(_event, ws) {
          const reply = (message: ServerMessage) => send(ws, message)
          session = syncSession({ db: config.db, hub, userId }, reply)
          reply(version ? { type: 'hello', version } : { type: 'hello' })
        },
        onMessage(event) {
          session?.message(String(event.data))
        },
        onClose() {
          session?.close()
        },
      }
    }),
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
