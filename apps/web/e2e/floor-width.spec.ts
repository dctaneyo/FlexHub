import { expect, test } from '@playwright/test'

test.beforeEach(({ browserName }, testInfo) => {
  test.skip(testInfo.project.name !== 'phone-light' || browserName !== 'chromium', 'phone only')
})
test('on a phone the floor tiles run the full width, even when every name is short', async ({
  page,
}) => {
  const day = '2032-07-12'
  // Once the hint about tapping a name has done its job it goes, and with it the widest line.
  await page.addInitScript(() => localStorage.setItem('flexhub.floorHint', '6'))
  await page.clock.install({ time: new Date(2032, 6, 12, 9, 20) })
  const rows = ['Al', 'Bo', 'Cy', 'Di', 'Ed', 'Flo'].map((n, i) => ({
    group: 'FULFILLMENT',
    gridName: `${n}, X`,
    employeeId: `77${i}1`,
    badges: [],
    isTl: false,
    warnings: [],
    startMin: 360,
    endMin: 870,
  }))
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
  await page.getByRole('button', { name: /^Add 6 to / }).click()
  await page.getByRole('link', { name: /^Floor/ }).click()
  const tiles = page.locator('.fx-tiles').first()
  await expect(tiles).toBeVisible()
  const grid = await tiles.boundingBox()
  const content = await page.locator('.fx-shell__content').boundingBox()
  expect(Math.round(grid?.width ?? 0)).toBe(Math.round(content?.width ?? -1))
})
