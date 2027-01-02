import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { RateLimiter } from '../auth/rateLimit'
import { type AuthDeps, requireSession, sameOrigin } from '../auth/routes'
import { normalizeGrid } from './grid'
import { extractGrid } from './openai'

const MAX_PHOTOS = 6
const MAX_PHOTO_BYTES = 4 * 1024 * 1024
const JPEG = [0xff, 0xd8, 0xff]
/** How long to wait for the model before giving up, so nothing hangs on a stalled connection. */
const READ_TIMEOUT_MS = 90_000

export interface ImportDeps extends AuthDeps {
  reader?: { apiKey: string; model: string; fetchImpl?: typeof fetch }
}

/**
 * Reads the daily grid from photos. The photos go to the model and nowhere else: they are not
 * saved, and the answer is sent back for you to review before anything is added to a day.
 */
export function importRoutes(deps: ImportDeps) {
  const routes = new Hono<{ Variables: { userId: string } }>()
  // Every photo costs money, so the account may import only a few times an hour.
  const limiter = new RateLimiter({ limit: 12, windowMs: 60 * 60_000, now: deps.now })

  routes.use('*', sameOrigin)
  routes.use('*', async (c, next) => {
    c.header('Cache-Control', 'no-store')
    await next()
  })
  routes.use('*', requireSession(deps))

  routes.get('/status', (c) => c.json({ available: Boolean(deps.reader) }))

  routes.post(
    '/grid',
    bodyLimit({
      maxSize: MAX_PHOTOS * MAX_PHOTO_BYTES + 64 * 1024,
      onError: (c) => c.json({ error: 'too-large' }, 413),
    }),
    async (c) => {
      if (!deps.reader) return c.json({ error: 'not-configured' }, 503)
      const limited = limiter.hit(c.get('userId'))
      if (!limited.allowed) {
        c.header('Retry-After', String(limited.retryAfterSeconds))
        return c.json({ error: 'rate-limited', retryAfterSeconds: limited.retryAfterSeconds }, 429)
      }
      let form: FormData
      try {
        form = await c.req.formData()
      } catch {
        return c.json({ error: 'bad-request' }, 400)
      }
      const files = form.getAll('photos').filter((f): f is File => typeof f !== 'string')
      if (files.length === 0 || files.length > MAX_PHOTOS)
        return c.json({ error: 'bad-request' }, 400)
      const images: Uint8Array[] = []
      for (const file of files) {
        const bytes = new Uint8Array(await file.arrayBuffer())
        // Only JPEG, which the app makes by resizing on the device.
        if (bytes.length > MAX_PHOTO_BYTES || !JPEG.every((b, i) => bytes[i] === b))
          return c.json({ error: 'bad-photo' }, 400)
        images.push(bytes)
      }
      try {
        const read = await extractGrid({
          ...deps.reader,
          images,
          signal: AbortSignal.timeout(READ_TIMEOUT_MS),
        })
        return c.json({ ...normalizeGrid([read.grid]), model: deps.reader.model })
      } catch (error) {
        console.error('grid import failed:', (error as Error).message)
        return c.json({ error: 'reader-failed' }, 502)
      }
    },
  )
  return routes
}
