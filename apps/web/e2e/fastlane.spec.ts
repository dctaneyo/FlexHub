import { expect, type Page, test } from '@playwright/test'

test.beforeEach(({ browserName }, testInfo) => {
  test.skip(
    testInfo.project.name !== 'phone-light' || browserName !== 'chromium',
    'phone-light only',
  )
})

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

async function today(page: Page, day: string, ids: [string, string, string]) {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number]
  await page.clock.install({ time: new Date(y, m - 1, d, 7, 0) })
  const rows = [row('Alva, Ren', ids[0]), row('Bock, Sam', ids[1]), row('Cole, Tia', ids[2])]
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
}

test('the Floor opens with the day’s count up top and a quiet start', async ({ page }) => {
  await today(page, '2031-11-11', ['9921', '9922', '9923'])
  await page.getByRole('link', { name: /^Floor/ }).click()
  // Up top, where everyone is right now: on the floor, out on a break, out on a meal.
  const stats = page.getByRole('group', { name: 'Right now' })
  await expect(stats).toContainText('On the floor')
  await expect(stats).toContainText('Break')
  await expect(stats).toContainText('Meal')
  const floorCount = async () =>
    Number(await stats.locator('.fx-stat').first().locator('.fx-stat__n').textContent())
  const before = await floorCount()

  const sam = page.locator('.fx-tile').filter({ hasText: /^Sam/ })
  await sam.click()
  await page.getByRole('dialog').getByRole('button', { name: 'Start timer' }).click()
  // Being timed is still being on the floor.
  expect(await floorCount()).toBe(before)
  await expect(page.getByText('Started Sam')).toBeVisible()
  // The tile already shows it started, so the note does not hang around.
  await expect(page.getByText('Started Sam')).toBeHidden({ timeout: 6000 })
  await sam.click()
  await expect(page.getByText('Stopped Sam')).toBeVisible()
})
