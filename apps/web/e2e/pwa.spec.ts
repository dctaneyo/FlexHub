import { type BrowserContext, expect, type Page, test } from '@playwright/test'

test.use({ serviceWorkers: 'allow' })
test.describe.configure({ mode: 'serial' })

/** Waits until the service worker controls this page, which is what makes offline work. */
async function controlled(page: Page) {
  await page.goto('/schedule')
  await page.evaluate(() => navigator.serviceWorker.ready)
  // The first visit installs the worker; a reload puts the page under its control.
  await page.reload()
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Schedule')
}

async function offline(context: BrowserContext, value: boolean) {
  await context.setOffline(value)
}

test.describe('installability', () => {
  test('links a valid web app manifest', async ({ page, request }) => {
    await page.goto('/schedule')
    const href = await page.locator('link[rel="manifest"]').getAttribute('href')
    expect(href).toBeTruthy()
    const response = await request.get(href as string)
    expect(response.status()).toBe(200)
    expect(response.headers()['content-type']).toMatch(/manifest\+json|application\/json/)
    const manifest = await response.json()
    expect(manifest).toMatchObject({
      name: 'FlexHub',
      short_name: 'FlexHub',
      start_url: '/schedule',
      scope: '/',
      display: 'standalone',
    })
    expect(
      manifest.icons.map(
        (i: { sizes: string; purpose?: string }) => `${i.sizes}${i.purpose ? `:${i.purpose}` : ''}`,
      ),
    ).toEqual(['192x192', '512x512', '512x512:maskable'])
  })

  test('every icon is a real PNG of the size it claims', async ({ page, request }) => {
    await page.goto('/schedule')
    const urls = [
      ...(await (await request.get('/manifest.webmanifest')).json()).icons.map(
        (i: { src: string; sizes: string }) => [i.src, i.sizes],
      ),
      ['/icons/apple-touch-icon.png', '180x180'],
    ]
    for (const [src, sizes] of urls) {
      const response = await request.get(src)
      expect(response.status(), src).toBe(200)
      expect(response.headers()['content-type'], src).toBe('image/png')
      const size = await page.evaluate(async (url) => {
        const bitmap = await createImageBitmap(await (await fetch(url)).blob())
        return `${bitmap.width}x${bitmap.height}`
      }, src)
      expect(size, src).toBe(sizes)
    }
  })

  test('declares what iOS needs to install it like an app', async ({ page }) => {
    await page.goto('/schedule')
    await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute(
      'href',
      '/icons/apple-touch-icon.png',
    )
    await expect(page.locator('meta[name="apple-mobile-web-app-capable"]')).toHaveAttribute(
      'content',
      'yes',
    )
    await expect(page.locator('meta[name="apple-mobile-web-app-title"]')).toHaveAttribute(
      'content',
      'FlexHub',
    )
    await expect(page.locator('meta[name="viewport"]')).toHaveAttribute(
      'content',
      /viewport-fit=cover/,
    )
  })

  test('the service worker file is never cached long-term', async ({ request }) => {
    const response = await request.get('/sw.js')
    expect(response.status()).toBe(200)
    expect(response.headers()['cache-control']).toBe('no-cache')
    expect(response.headers()['content-type']).toMatch(/javascript/)
  })
})

test.describe('working without a connection', () => {
  test('registers a service worker that takes control of the page', async ({ page }) => {
    await controlled(page)
    const scope = await page.evaluate(
      async () => (await navigator.serviceWorker.getRegistration())?.scope,
    )
    expect(scope).toBe(`${new URL(page.url()).origin}/`)
  })

  test('opens, fully styled, with the network off', async ({ page, context }) => {
    await controlled(page)
    await offline(context, true)
    try {
      await page.reload()
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Schedule')
      await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible()
      // Fonts and styles came from the cache, not a fallback.
      expect(
        await page.evaluate(() =>
          document.fonts.check('16px "Atkinson Hyperlegible Next Variable"'),
        ),
      ).toBe(true)
      expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).not.toBe(
        'rgba(0, 0, 0, 0)',
      )
    } finally {
      await offline(context, false)
    }
  })

  test('says it is offline, and every screen still works', async ({ page, context }) => {
    await controlled(page)
    await offline(context, true)
    try {
      await expect(page.getByRole('banner').getByRole('status')).toHaveText(/Offline/)
      for (const label of ['Batches', 'Notes', 'Team', 'Schedule']) {
        await page
          .getByRole('navigation', { name: 'Main' })
          .getByRole('link', { name: label })
          .click()
        await expect(page.getByRole('heading', { level: 1 })).toHaveText(label)
      }
    } finally {
      await offline(context, false)
    }
  })

  test('opens a deep link and the design system page with the network off', async ({
    page,
    context,
  }) => {
    await controlled(page)
    await offline(context, true)
    try {
      await page.goto('/notes')
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Notes')
      await page.goto('/system')
      await expect(page.getByRole('heading', { name: 'Quarter' })).toBeVisible()
    } finally {
      await offline(context, false)
    }
  })

  test('has the PDF template cached for generating plans offline', async ({ page, context }) => {
    await controlled(page)
    await offline(context, true)
    try {
      const result = await page.evaluate(async () => {
        const response = await fetch('/templates/Target_2410_Daily_Plan_Blank.pdf')
        return {
          ok: response.ok,
          type: response.headers.get('content-type'),
          bytes: (await response.arrayBuffer()).byteLength,
        }
      })
      expect(result).toEqual({ ok: true, type: 'application/pdf', bytes: 235641 })
    } finally {
      await offline(context, false)
    }
  })

  test('goes back to Synced when the connection returns', async ({ page, context }) => {
    await controlled(page)
    await offline(context, true)
    await expect(page.getByRole('banner').getByRole('status')).toHaveText(/Offline/)
    await offline(context, false)
    await expect(page.getByRole('banner').getByRole('status')).toHaveText('Synced', {
      timeout: 20_000,
    })
  })

  test('server endpoints are not swallowed by the app fallback', async ({ page }) => {
    await controlled(page)
    const health = await page.evaluate(async () => {
      const response = await fetch('/health')
      return { type: response.headers.get('content-type'), body: await response.json() }
    })
    expect(health.type).toContain('application/json')
    expect(health.body.status).toBe('ok')
  })
})

test.describe('staying current', () => {
  test('the server reports its build, and a page that is behind says so without being closed', async ({
    page,
  }) => {
    // Pretend the server has a build from the future, the way it does right after a deploy.
    const newer = String(Date.now() + 86_400_000)
    await page.routeWebSocket('**/ws', (ws) => {
      const server = ws.connectToServer()
      server.onMessage((message) => {
        const text = String(message)
        ws.send(text.includes('"hello"') ? JSON.stringify({ type: 'hello', version: newer }) : text)
      })
      ws.onMessage((message) => server.send(message))
    })
    await page.goto('/schedule')
    await page.evaluate(() => navigator.serviceWorker.ready)
    // No restart, no reload: the app is open and the toast comes on its own.
    const toast = page.getByText('A new version of FlexHub is ready')
    await expect(toast).toBeVisible({ timeout: 20_000 })

    // Its button gives a clean reload into the current build.
    await page.evaluate(() => {
      ;(window as unknown as { stale: boolean }).stale = true
    })
    await Promise.all([
      page.waitForEvent('load'),
      page.getByRole('button', { name: 'Reload' }).click(),
    ])
    expect(
      await page.evaluate(() => (window as unknown as { stale?: boolean }).stale ?? false),
    ).toBe(false)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Schedule')
  })

  test('an up-to-date page stays quiet', async ({ page }) => {
    await page.goto('/schedule')
    await expect(page.locator('.fx-sync')).toHaveText('Synced')
    await page.waitForTimeout(8000)
    await expect(page.getByText('A new version of FlexHub is ready')).toHaveCount(0)
  })
})
