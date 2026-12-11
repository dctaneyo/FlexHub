import { expect, test } from '@playwright/test'

test.beforeEach(({ browserName }, testInfo) => {
  test.skip(testInfo.project.name !== 'phone-light' || browserName !== 'chromium', 'phone only')
})
test('every tile is the same height, shows the shift and a pill each, and a person out gets a sash', async ({
  page,
}) => {
  const day = '2032-12-14'
  await page.clock.install({ time: new Date(2032, 11, 14, 7, 0) })
  const hours = [
    [360, 870],
    [360, 870],
    [420, 930],
    [540, 780],
  ]
  const rows = ['Alva, Ren', 'Bock, Sam', 'Cole, Tia', 'Dean, Wes'].map((gridName, i) => ({
    group: 'FULFILLMENT',
    gridName,
    employeeId: `41${i}1`,
    badges: [],
    isTl: false,
    warnings: [],
    startMin: hours[i]?.[0] as number,
    endMin: hours[i]?.[1] as number,
  }))
  await page.addInitScript(() => localStorage.setItem('flexhub.floorHint', '6'))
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
  await page.getByRole('button', { name: /^Add 4 to / }).click()
  await page.getByRole('link', { name: /^Schedule/ }).click()
  await page.getByRole('button', { name: 'Build schedule' }).click()
  await expect(page.getByRole('button', { name: 'Build schedule' })).toHaveCount(0)
  await page.getByRole('link', { name: /^Floor/ }).click()
  await page.clock.runFor('01:25:00')
  const tile = (name: string) =>
    page
      .locator('.fx-tile')
      .filter({ has: page.locator('.fx-tile__name', { hasText: new RegExp(`^${name}$`) }) })
  // The shift beside the name, and break and meal as pills with their times.
  await expect(tile('Ren')).toContainText('(6a–2:30p)')
  await expect(tile('Ren').locator('.fx-pill[data-kind="break"]')).toBeVisible()
  await expect(tile('Ren').locator('.fx-pill[data-kind="meal"]')).toBeVisible()
  // A four hour shift has a break and no meal: the meal pill is there, with dashes for its time.
  await expect(tile('Wes')).toContainText('Meal ---')
  await expect(tile('Wes').locator('.fx-pill[data-kind="meal"][data-state="none"]')).toBeVisible()
  // Out on a break: greyed, with a sash saying when they are due back.
  await tile('Ren').click()
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /^Send Break/ })
    .click()
  await expect(tile('Ren')).toHaveAttribute('data-away', 'true')
  await expect(tile('Ren').locator('.fx-tile__sash')).toContainText(/Due back \d+:\d\d[ap]/)
  // Same height whatever is on them: with a meal, without one, and out on a break.
  const heights = await Promise.all(
    ['Ren', 'Sam', 'Tia', 'Wes'].map(async (n) =>
      Math.round((await tile(n).boundingBox())?.height ?? 0),
    ),
  )
  expect(new Set(heights).size).toBe(1)
  expect(heights[0]).toBeGreaterThan(100)
})
