import AxeBuilder from '@axe-core/playwright'
import { test as base, expect, type Page } from '@playwright/test'
import { E2E_PIN, E2E_SETUP_CODE } from './global-setup'

let problems: string[] = []

/**
 * One browser page for the whole story, so being signed in carries from one step to the next.
 * (Playwright normally gives every test a fresh browser.)
 */
const test = base.extend<object, { shared: Page }>({
  shared: [
    async ({ browser }, use, workerInfo) => {
      const {
        viewport,
        deviceScaleFactor,
        isMobile,
        hasTouch,
        colorScheme,
        baseURL,
        serviceWorkers,
      } = workerInfo.project.use
      const context = await browser.newContext({
        viewport,
        deviceScaleFactor,
        isMobile,
        hasTouch,
        colorScheme,
        baseURL,
        serviceWorkers,
        storageState: { cookies: [], origins: [] },
      })
      const page = await context.newPage()
      page.on('pageerror', (error) => problems.push(`pageerror: ${error.message}`))
      page.on('console', (message) => {
        // Wrong PINs are answered with 401/429 on purpose, and the browser logs those.
        // The refused WebSocket is the product working as intended, and so is a reconnect tried
        // while the test has the device offline on purpose.
        const expected =
          /status of 4(01|03|09|29)|HTTP Authentication failed|ERR_INTERNET_DISCONNECTED/
        if (message.type() === 'error' && !expected.test(message.text())) {
          problems.push(`console: ${message.text()}`)
        }
      })
      await use(page)
      await context.close()
    },
    { scope: 'worker' },
  ],
})

// One story told in order against a fresh server: set up, use, sign out, sign back in.
test.describe.configure({ mode: 'serial' })

test.afterEach(() => {
  const found = problems
  problems = []
  expect(found).toEqual([])
})

async function tapPin(page: Page, pin: string) {
  for (const digit of pin) await page.getByRole('button', { name: digit, exact: true }).click()
}

async function settledScan(page: Page) {
  await page.waitForFunction(() =>
    document.getAnimations().every((a) => a.effect?.getTiming().iterations === Infinity),
  )
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
    .analyze()
  return results.violations.map((v) => ({
    rule: v.id,
    targets: v.nodes.map((n) => n.target.join(' ')),
  }))
}

async function tooSmall(page: Page) {
  return page.evaluate(() => {
    const small: string[] = []
    for (const el of document.querySelectorAll<HTMLElement>('button, input, a[href]')) {
      const box = el.getBoundingClientRect()
      if (box.width === 0 || box.height === 0) continue
      if (box.width < 47.5 || box.height < 47.5) {
        small.push(
          `${el.getAttribute('aria-label') ?? el.textContent?.trim()} ${Math.round(box.width)}x${Math.round(box.height)}`,
        )
      }
    }
    return small
  })
}

test.describe('the first run', () => {
  test('a new device is asked to set up, and nothing of the app shows', async ({
    shared: page,
  }) => {
    await page.goto('/schedule')
    await expect(page.getByRole('heading', { name: 'Set up FlexHub' })).toBeVisible()
    await expect(page.getByLabel('Setup code')).toBeVisible()
    await expect(page.getByRole('navigation', { name: 'Main' })).toHaveCount(0)
    expect(await settledScan(page)).toEqual([])
    expect(await tooSmall(page)).toEqual([])
  })

  test('the setup code step needs a code', async ({ shared: page }) => {
    await page.goto('/schedule')
    await page.getByRole('button', { name: 'Continue' }).click()
    await expect(page.getByRole('alert')).toHaveText('Enter the setup code.')
  })

  test('a wrong setup code sends you back to try again', async ({ shared: page }) => {
    await page.goto('/schedule')
    await page.getByLabel('Setup code').fill('this-is-not-the-code')
    await page.getByRole('button', { name: 'Continue' }).click()
    await tapPin(page, E2E_PIN)
    await tapPin(page, E2E_PIN)
    await expect(page.getByLabel('Setup code')).toBeVisible()
    await expect(page.getByRole('alert')).toContainText("That setup code isn't right")
  })

  test('two different PINs are not accepted', async ({ shared: page }) => {
    await page.goto('/schedule')
    await page.getByLabel('Setup code').fill(E2E_SETUP_CODE)
    await page.getByRole('button', { name: 'Continue' }).click()
    await expect(page.getByRole('group', { name: 'Choose a 6-digit PIN' })).toBeVisible()
    expect(await settledScan(page)).toEqual([])
    expect(await tooSmall(page)).toEqual([])
    await tapPin(page, E2E_PIN)
    await expect(page.getByRole('group', { name: 'Enter the PIN again' })).toBeVisible()
    await tapPin(page, '111111')
    await expect(page.getByRole('group', { name: 'Choose a 6-digit PIN' })).toBeVisible()
    await expect(page.getByRole('alert')).toHaveText("Those PINs didn't match. Choose again.")
  })

  test('setting up creates the account and opens the app', async ({ shared: page }) => {
    await page.goto('/schedule')
    await page.getByLabel('Setup code').fill(E2E_SETUP_CODE)
    await page.getByRole('button', { name: 'Continue' }).click()
    await tapPin(page, E2E_PIN)
    await tapPin(page, E2E_PIN)
    await expect(page.getByRole('heading', { level: 1, name: 'Schedule' })).toBeVisible()
    await expect(page.getByRole('banner').getByRole('status')).toHaveText('Synced')
  })

  test('the session cookie is safe and the device is remembered', async ({ shared: page }) => {
    await page.goto('/schedule')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    const cookies = await page.context().cookies()
    const session = cookies.find((c) => c.name === 'fh_session')
    expect(session).toMatchObject({ httpOnly: true, sameSite: 'Strict', path: '/' })
    // JavaScript on the page cannot read it.
    expect(await page.evaluate(() => document.cookie)).not.toContain('fh_session')
    expect(await page.evaluate(() => localStorage.getItem('flexhub.signedIn'))).toBe('1')
  })

  test('closing and reopening the app stays signed in', async ({ shared: page }) => {
    await page.goto('/notes')
    await expect(page.getByRole('heading', { level: 1, name: 'Notes' })).toBeVisible()
    await page.reload()
    await expect(page.getByRole('heading', { level: 1, name: 'Notes' })).toBeVisible()
  })
})

test.describe('signing out and back in', () => {
  test('Settings signs this device out and shows the PIN screen', async ({ shared: page }) => {
    await page.goto('/schedule')
    await page.getByRole('button', { name: 'Settings' }).click()
    await page
      .getByRole('menu', { name: 'Settings' })
      .getByRole('menuitem', { name: 'Sign out' })
      .click()
    await expect(page.getByRole('group', { name: 'Enter your PIN' })).toBeVisible()
    await expect(page.getByRole('navigation', { name: 'Main' })).toHaveCount(0)
    expect(await page.evaluate(() => localStorage.getItem('flexhub.signedIn'))).toBeNull()
  })

  test('a signed-out device stays signed out after a reload', async ({ shared: page }) => {
    await page.goto('/schedule')
    await expect(page.getByRole('group', { name: 'Enter your PIN' })).toBeVisible()
  })

  test('the PIN screen passes accessibility checks with large keys', async ({ shared: page }) => {
    await page.goto('/schedule')
    await expect(page.getByRole('group', { name: 'Enter your PIN' })).toBeVisible()
    expect(await settledScan(page)).toEqual([])
    expect(await tooSmall(page)).toEqual([])
    const keys = await page
      .locator('.fx-pin__key:not(.fx-pin__key--blank)')
      .evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().height)))
    for (const height of keys) expect(height).toBeGreaterThanOrEqual(72)
  })

  test('digits fill the marks without being shown', async ({ shared: page }) => {
    await page.goto('/schedule')
    await page.getByRole('button', { name: '2', exact: true }).click()
    await page.getByRole('button', { name: '4', exact: true }).click()
    await expect(page.locator('.fx-pin').getByRole('status')).toHaveText('2 of 6 digits')
    expect(await page.locator('.fx-pin__mark[data-filled="true"]').count()).toBe(2)
    await expect(page.locator('.fx-pin')).not.toContainText('24')
    await page.getByRole('button', { name: 'Delete last digit' }).click()
    await expect(page.locator('.fx-pin').getByRole('status')).toHaveText('1 of 6 digits')
  })

  test('a wrong PIN says how many tries are left', async ({ shared: page }) => {
    await page.goto('/schedule')
    await tapPin(page, '000000')
    await expect(page.getByRole('alert')).toHaveText('Wrong PIN. 4 tries left.')
    await expect(page.locator('.fx-pin').getByRole('status')).toHaveText('0 of 6 digits')
  })

  test('the physical keyboard works too, and the right PIN signs back in', async ({
    shared: page,
  }) => {
    await page.goto('/schedule')
    // The keypad appears once the app has checked with the server; typing before then has
    // nothing to receive it.
    await expect(page.getByRole('group', { name: 'Enter your PIN' })).toBeVisible()
    await page.keyboard.type(E2E_PIN)
    // The doors stay shut over the app while it loads, then part and are gone.
    const doors = page.locator('.fx-auth--vault')
    await expect(doors).toContainText('Loading your day')
    await expect(doors).toHaveCount(0)
    await expect(page.getByRole('heading', { level: 1, name: 'Schedule' })).toBeVisible()
  })

  test('signing out clears this device, warns about unsent changes, and signing in brings the data back', async ({
    shared: page,
  }) => {
    const note = async (text: string) => {
      await page.getByRole('button', { name: 'Tap here and type…' }).click()
      await page.keyboard.type(text)
      await page.getByRole('button', { name: 'Done', exact: true }).click()
      await expect(page.getByRole('listitem').filter({ hasText: text })).toBeVisible()
      // Typed lines are written a moment after the last key.
      await page.waitForTimeout(600)
    }
    const openSignOut = async () => {
      await page.getByRole('button', { name: 'Settings' }).click()
      await page
        .getByRole('menu', { name: 'Settings' })
        .getByRole('menuitem', { name: 'Sign out' })
        .click()
    }
    await page.goto('/notes?day=2031-09-09')
    await expect(page.locator('.fx-sync')).toHaveText('Synced')
    await note('Saved on the server')
    await expect(page.locator('.fx-sync')).toHaveText('Synced')

    // With a change that has not been sent, signing out asks first, and Cancel keeps everything.
    await page.context().setOffline(true)
    await note('Not sent yet')
    await expect(page.locator('.fx-sync')).toContainText('waiting')
    // Tapping it says what is waiting, in words.
    await page.getByRole('button', { name: /waiting/ }).click()
    const waiting = page.getByRole('dialog', { name: 'Waiting to send' })
    await expect(waiting).toContainText('1 note')
    await waiting.getByRole('button', { name: 'Close' }).click()
    await openSignOut()
    await expect(page.getByRole('alertdialog')).toContainText(
      "1 change hasn't sent. Signing out loses it.",
    )
    await page.getByRole('button', { name: 'Cancel' }).click()
    await expect(page.getByRole('listitem').filter({ hasText: 'Not sent yet' })).toBeVisible()
    await page.context().setOffline(false)
    await expect(page.locator('.fx-sync')).toHaveText('Synced')

    // Signing out empties this device's copy.
    await openSignOut()
    await expect(page.getByRole('group', { name: 'Enter your PIN' })).toBeVisible()
    const stored = await page.evaluate(
      () =>
        new Promise<number>((resolve, reject) => {
          const open = indexedDB.open('flexhub')
          open.onerror = () => reject(open.error)
          open.onsuccess = () => {
            const tx = open.result.transaction(['rows', 'outbox'], 'readonly')
            let total = 0
            for (const name of ['rows', 'outbox']) {
              const count = tx.objectStore(name).count()
              count.onsuccess = () => {
                total += count.result
              }
            }
            tx.oncomplete = () => resolve(total)
          }
        }),
    )
    expect(stored).toBe(0)

    // Signing back in fetches it again from the server.
    await page.keyboard.type(E2E_PIN)
    await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible()
    await page.goto('/notes?day=2031-09-09')
    await expect(
      page.getByRole('listitem').filter({ hasText: 'Saved on the server' }),
    ).toBeVisible()
    await expect(page.getByRole('listitem').filter({ hasText: 'Not sent yet' })).toBeVisible()
  })
  test('five wrong tries lock the keypad, and say for how long', async ({ shared: page }) => {
    await page
      .getByRole('button', { name: 'Settings' })
      .click()
      .catch(() => {})
    await page.goto('/schedule')
    await page.getByRole('button', { name: 'Settings' }).click()
    await page.getByRole('menuitem', { name: 'Sign out' }).click()
    for (let i = 0; i < 5; i++) {
      await expect(page.getByRole('button', { name: '0', exact: true })).toBeEnabled()
      await tapPin(page, '000000')
      await expect(page.getByRole('alert')).toBeVisible()
    }
    await expect(page.getByRole('alert')).toHaveText('Too many tries. Try again in 1 minute.')
    await expect(page.getByRole('button', { name: '1', exact: true })).toBeDisabled()
    expect(await settledScan(page)).toEqual([])
  })

  test('a locked account refuses even the right PIN', async ({ request }) => {
    const response = await request.post('/api/auth/login', { data: { pin: E2E_PIN } })
    expect(response.status()).toBe(429)
    expect(Number(response.headers()['retry-after'])).toBeGreaterThan(0)
  })
})

test.describe('protection', () => {
  test('the live connection is refused without a session', async ({ shared: page }) => {
    await page.goto('/schedule')
    const outcome = await page.evaluate(
      () =>
        new Promise<string>((resolve) => {
          const ws = new WebSocket(`ws://${location.host}/ws`)
          ws.onopen = () => resolve('open')
          ws.onerror = () => resolve('refused')
        }),
    )
    expect(outcome).toBe('refused')
  })

  test('other API paths answer in JSON, not with the app', async ({ request }) => {
    const response = await request.get('/api/anything')
    expect(response.status()).toBe(404)
    expect(response.headers()['content-type']).toContain('application/json')
  })

  test('a sign-in sent from another website is refused', async ({ request }) => {
    const response = await request.post('/api/auth/login', {
      data: { pin: E2E_PIN },
      headers: { origin: 'https://evil.example' },
    })
    expect(response.status()).toBe(403)
  })
})
