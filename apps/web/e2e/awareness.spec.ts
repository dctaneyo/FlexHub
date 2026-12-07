import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

test.beforeEach(({ browserName }, testInfo) => {
  test.skip(
    testInfo.project.name !== 'phone-light' || browserName !== 'chromium',
    'phone-light only',
  )
})

const day = '2031-08-01'
const row = (gridName: string, employeeId: string) => ({
  group: 'FULFILLMENT',
  gridName,
  employeeId,
  badges: [],
  isTl: false,
  warnings: [],
  startMin: 420,
  endMin: 930,
})

test('tabs say what needs you, and who is away is visible on both screens', async ({ page }) => {
  await page.clock.install({ time: new Date(2031, 7, 1, 7, 0) })
  const rows = [row('Alva, Ren', '9701'), row('Bock, Sam', '9702'), row('Cole, Tia', '9703')]
  await page.route('**/api/import/status', (route) => route.fulfill({ json: { available: true } }))
  await page.route('**/api/import/grid', (route) =>
    route.fulfill({ json: { gridDate: day, notes: [], rows, model: 'test' } }),
  )
  await page.goto('/team')
  await page.getByRole('button', { name: 'Import from photos' }).click()
  const jpeg = await page.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = 20
    c.height = 20
    c.getContext('2d')?.fillRect(0, 0, 10, 10)
    return c.toDataURL('image/jpeg').split(',')[1] as string
  })
  await page
    .getByLabel('Photos of the daily grid')
    .setInputFiles({ name: 'g.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(jpeg, 'base64') })
  await page.getByRole('button', { name: 'Read the grid' }).click()
  await page.getByRole('button', { name: /^Add 3 to / }).click()
  await expect(page.getByRole('button').filter({ hasText: /^Tia/ })).toBeVisible()

  await page.getByRole('link', { name: 'Schedule' }).click()
  await page.getByRole('button', { name: 'Build schedule' }).click()
  await expect(page.getByText('Schedule built.')).toBeVisible()
  const schedule = page.getByRole('link', { name: /^Schedule/ })
  // At 7:00 nothing is due yet, so the tab is quiet.
  await expect(schedule).not.toContainText('due now')

  // Two hours on, breaks are due, and the tab says how many without opening it.
  await page.clock.runFor('02:30:00')
  await expect(schedule).toContainText('due now')
  await expect(page.getByRole('heading', { name: /^Due now/ })).toBeVisible()

  // One tap sends Ren on break; Ren is now away, and the screen says until when.
  await page.getByRole('button', { name: 'Ren break taken' }).click()
  // The break was planned over an hour ago, so it asks: going now, or already taken.
  await page.getByRole('button', { name: 'Going now' }).click()
  await expect(page.getByRole('heading', { name: 'On Break (1)' })).toBeVisible()
  await expect(
    page.getByRole('listitem').filter({ hasText: /^Ren/ }).filter({ hasText: 'back ' }),
  ).toBeVisible()
  await page.waitForFunction(() => document.getAnimations().length === 0)
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])

  // On the Floor, Ren's tile says so, so nobody times a batch for someone on break.
  await page.getByRole('link', { name: /^Floor/ }).click()
  const tile = (name: string) =>
    page
      .locator('.fx-tile')
      .filter({ has: page.locator('.fx-tile__name', { hasText: new RegExp(`^${name}$`) }) })
  await expect(tile('Ren')).toContainText('On break, back')
  await expect(tile('Sam')).not.toContainText('On break')
  // A long timer shows on the Floor tab from anywhere.
  await tile('Sam').click()
  await page.getByRole('menuitem', { name: 'Start timer' }).click()
  await page.clock.runFor('26:00')
  const batches = page.getByRole('link', { name: /^Floor/ })
  await expect(batches).toContainText('getting long')
  await page.getByRole('link', { name: /^Notes/ }).click()
  await expect(batches).toContainText('getting long')
  await page.getByRole('link', { name: /^Floor/ }).click()
  await page.clock.runFor('05:00')
  await expect(batches).toContainText('over the limit')
  await page.waitForFunction(() => document.getAnimations().length === 0)
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
})
