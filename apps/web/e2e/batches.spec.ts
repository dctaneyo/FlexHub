import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'

const DAY = '2031-05-05'
const OTHER_DAY = '2031-05-06'
test.beforeEach(({ browserName }, testInfo) => {
  test.skip(
    testInfo.project.name !== 'phone-light' || browserName !== 'chromium',
    'phone-light only',
  )
})

const row = (extra: Record<string, unknown>) => ({
  group: 'FULFILLMENT',
  badges: [],
  isTl: false,
  warnings: [],
  startMin: 360,
  endMin: 870,
  ...extra,
})
const grid = (day: string) => ({
  gridDate: day,
  notes: [],
  rows: [
    row({ gridName: 'Alva, Ren', employeeId: '9001' }),
    row({ gridName: 'Bock, Sam', employeeId: '9002' }),
    row({ gridName: 'Dunn, Lead', employeeId: '9004', badges: ['TL'], isTl: true }),
  ],
})

async function addTheTeam(page: Page, day = DAY) {
  await page.route('**/api/import/status', (route) => route.fulfill({ json: { available: true } }))
  await page.route('**/api/import/grid', (route) =>
    route.fulfill({ json: { ...grid(day), model: 'test' } }),
  )
  await page.goto(`/team?day=${day}`)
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
  await expect(page.getByRole('button').filter({ hasText: 'Sam' })).toBeVisible()
}

test('times a batch up from zero, warns at 25 minutes, goes over after 30, and keeps the record', async ({
  page,
}) => {
  await addTheTeam(page)
  await page.getByRole('link', { name: 'Batches' }).click()
  // The team lead does not run batches.
  await expect(page.getByRole('button', { name: /Start timer for/ })).toHaveCount(2)
  await expect(page.getByRole('button', { name: 'Start timer for Lead' })).toHaveCount(0)

  await page.clock.install()
  await page.getByRole('button', { name: 'Start timer for Ren' }).click()
  const clock = page.getByRole('timer')
  await expect(clock).toHaveText('0:00')
  await expect(page.getByText('1 timing')).toBeVisible()

  await page.clock.runFor('24:00')
  await expect(clock).toHaveText('24:00')
  await expect(page.getByText('Check', { exact: true })).toHaveCount(0)

  await page.clock.runFor('01:00')
  await expect(clock).toHaveText('25:00')
  await expect(page.getByText('Check', { exact: true })).toBeVisible()

  await page.clock.runFor('05:00')
  await expect(clock).toHaveText('30:00')
  await expect(page.getByText('Over 30')).toHaveCount(0) // exactly 30:00 is not over yet
  await page.clock.runFor('00:02')
  await expect(clock).toHaveText('30:02')
  await expect(page.getByText('Over 30')).toBeVisible()
  await page.waitForFunction(() => document.getAnimations().length === 0)
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])

  await page.getByRole('button', { name: 'Stop timer for Ren' }).click()
  await expect(page.getByText('Stopped Ren at 30:02')).toBeVisible()
  await expect(page.getByText('Nobody is timing a batch')).toBeVisible()
  await expect(page.getByText('1 done, last 30:02')).toBeVisible()

  // Undo puts it back, still counting from the original start.
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(page.getByRole('timer')).toBeVisible()
})

test('timers keep their place across a reload', async ({ page }) => {
  await addTheTeam(page, OTHER_DAY)
  await page.getByRole('link', { name: 'Batches' }).click()
  await page.getByRole('button', { name: 'Start timer for Sam' }).click()
  await expect(page.getByRole('timer')).toBeVisible()
  await page.waitForTimeout(2200)
  await page.goto(`/batches?day=${OTHER_DAY}`)
  await expect(page.getByRole('timer')).not.toHaveText('0:00')
  await expect(page.getByRole('timer')).not.toHaveText('0:01')
})
