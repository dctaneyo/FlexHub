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
  startMin: 360,
  endMin: 870,
})
async function importGrid(page: Page, DAY: string, ids: [string, string, string]) {
  const rows = [row('Alva, Ren', ids[0]), row('Bock, Sam', ids[1]), row('Cole, Tia', ids[2])]
  await page.route('**/api/import/status', (route) => route.fulfill({ json: { available: true } }))
  await page.route('**/api/import/grid', (route) =>
    route.fulfill({ json: { gridDate: DAY, notes: [], rows, model: 'test' } }),
  )
  await page.goto(`/team?day=${DAY}`)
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
test('a day can be cleared and started over', async ({ page }) => {
  await importGrid(page, '2031-12-10', ['9901', '9902', '9903'])
  await page.getByRole('link', { name: /^Schedule/ }).click()
  await page.getByRole('button', { name: 'Build schedule' }).click()
  await expect(page.getByText('Schedule built.')).toBeVisible()
  await page.getByRole('link', { name: /^Team/ }).click()
  // Asks first, and says what will go.
  await page.getByRole('button', { name: 'Clear this day…' }).click()
  const dialog = page.getByRole('alertdialog')
  await expect(dialog).toContainText('3 team members')
  await expect(dialog).toContainText('breaks and meals')
  await expect(
    dialog.getByRole('switch', { name: /3 people who are on no other day/ }),
  ).toBeVisible()
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(page.getByRole('button').filter({ hasText: /^Tia/ })).toBeVisible()
  // Confirmed: the day is empty everywhere.
  await page.getByRole('button', { name: 'Clear this day…' }).click()
  await page.getByRole('button', { name: 'Clear day' }).click()
  await expect(page.getByText('Cleared')).toBeVisible()
  await expect(page.getByText('No team added yet')).toBeVisible()
  await page.getByRole('link', { name: /^Schedule/ }).click()
  await expect(page.getByText('No schedule yet')).toBeVisible()
})
test('Undo brings the whole day back', async ({ page }) => {
  await importGrid(page, '2031-12-11', ['9911', '9912', '9913'])
  await page.getByRole('link', { name: /^Schedule/ }).click()
  await page.getByRole('button', { name: 'Build schedule' }).click()
  await expect(page.getByText('Schedule built.')).toBeVisible()
  await page.getByRole('link', { name: /^Team/ }).click()
  await page.getByRole('button', { name: 'Clear this day…' }).click()
  await page.getByRole('button', { name: 'Clear day' }).click()
  await expect(page.getByText('No team added yet')).toBeVisible()
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(page.getByRole('button').filter({ hasText: /^Tia/ })).toBeVisible()
  await page.getByRole('link', { name: /^Schedule/ }).click()
  await expect(page.getByRole('button', { name: 'Schedule options' })).toBeVisible()
  await expect(page.getByRole('button', { name: /^Break \d+:\d\d[ap]/ }).first()).toBeVisible()
})
