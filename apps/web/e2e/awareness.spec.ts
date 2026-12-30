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

test('Floor says what needs you, and who is away is visible on the tiles', async ({ page }) => {
  await page.clock.install({ time: new Date(2031, 7, 1, 7, 0) })
  const rows = [row('Alva, Ren', '9701'), row('Bock, Sam', '9702'), row('Cole, Tia', '9703')]
  await page.route('**/api/import/status', (route) => route.fulfill({ json: { available: true } }))
  await page.route('**/api/import/grid', (route) =>
    route.fulfill({ json: { gridDate: day, notes: [], rows, model: 'test' } }),
  )
  await page.goto('/team')
  await page.getByRole('button', { name: 'Import the grid' }).click()
  await page.getByRole('button', { name: 'Use photos instead' }).click()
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
  const floor = page.getByRole('link', { name: /^Floor/ })
  const schedule = page.getByRole('link', { name: /^Schedule/ })
  const tile = (name: string) =>
    page
      .locator('.fx-tile')
      .filter({ has: page.locator('.fx-tile__name', { hasText: new RegExp(`^${name}$`) }) })
  // At 7:00 nothing needs anyone, so the tab is quiet.
  await expect(floor).not.toContainText('need you')
  // Two hours on, breaks are due. Not everyone's get logged, so no tab counts them.
  await page.clock.runFor('02:30:00')
  await expect(floor).not.toContainText('need you')
  await expect(schedule).not.toContainText('need you')
  await floor.click()
  const due = page
    .locator('.fx-tile:has(.fx-strip__mark[data-kind="break"][data-state="soon"])')
    .first()
  await expect(due).toBeVisible()
  const who = (await due.locator('.fx-tile__name').textContent()) ?? ''
  // A due break is a bar down the side, never the amber of a timer.
  await expect(due.locator('.fx-strip__mark[data-kind="break"][data-state="soon"]')).toBeVisible()
  await expect(due).not.toHaveAttribute('data-status', /watch|over/)
  // One tap sends them on break; their tile says until when, so nobody times a batch for them.
  await due.click()
  await page.getByRole('dialog').getByRole('button', { name: 'Send Break' }).click()
  await expect(tile(who)).toContainText('On break')
  await expect(tile(who)).toHaveAttribute('data-away', 'true')
  await page.waitForFunction(() =>
    document.getAnimations().every((a) => a.effect?.getTiming().iterations === Infinity),
  )
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
  // A long timer shows on the Floor tab from anywhere.
  const other = page.locator('.fx-tile', { hasNotText: 'On break' }).first()
  const name = (await other.locator('.fx-tile__name').textContent()) ?? ''
  await other.click()
  await page.getByRole('dialog').getByRole('button', { name: 'Start timer' }).click()
  await page.clock.runFor('26:00')
  await expect(floor).toContainText('need you')
  await page.getByRole('link', { name: /^Notes/ }).click()
  await expect(floor).toContainText('need you')
  await page.getByRole('link', { name: /^Floor/ }).click()
  await page.clock.runFor('05:00')
  await expect(tile(name)).toHaveAttribute('data-status', 'over')
  await page.waitForFunction(() =>
    document.getAnimations().every((a) => a.effect?.getTiming().iterations === Infinity),
  )
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
})
