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
}

test('Taken is one tap from every view of the schedule', async ({ page }) => {
  await today(page, '2031-11-10', ['9911', '9912', '9913'])
  await page.getByRole('link', { name: /^Schedule/ }).click()
  await page.getByRole('button', { name: 'Build schedule' }).click()
  await expect(page.getByText('Schedule built.')).toBeVisible()
  await page.clock.runFor('02:30:00')

  await page.getByRole('radio', { name: 'By time' }).click()
  const row1 = page.getByRole('button', { name: /break taken$/ }).first()
  await row1.click()
  await page.getByRole('button', { name: 'Going now' }).click()
  await expect(
    page.locator('.fx-schedule__main .fx-roster__row').filter({ hasText: /Taken \d+:\d\d[ap]/ }),
  ).toHaveCount(1)
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(
    page.locator('.fx-schedule__main .fx-roster__row').filter({ hasText: /Taken \d+:\d\d[ap]/ }),
  ).toHaveCount(0)

  await page.getByRole('radio', { name: 'By person' }).click()
  await page
    .getByRole('button', { name: /break taken$/ })
    .first()
    .click()
  await page.getByRole('button', { name: 'Going now' }).click()
  await expect(page.getByRole('button', { name: /Break .*, taken/ })).toHaveCount(1)
})
test('a break that was missed earlier can be marked taken without sending them on break', async ({
  page,
}) => {
  await today(page, '2031-11-14', ['9941', '9942', '9943'])
  await page.getByRole('link', { name: /^Schedule/ }).click()
  await page.getByRole('button', { name: 'Build schedule' }).click()
  await expect(page.getByText('Schedule built.')).toBeVisible()
  await page.clock.runFor('02:30:00')
  await page.getByRole('button', { name: 'Ren break taken' }).click()
  await page.getByRole('button', { name: 'Already taken' }).click()
  await expect(page.getByText('Ren break taken')).toBeVisible()
  await expect(page.getByRole('heading', { name: /^On Break/ })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Ren break taken' })).toHaveCount(0)
})

test('Batches opens on the grid, with the day’s count up top and a quiet start', async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.removeItem('flexhub.batchView'))
  await today(page, '2031-11-11', ['9921', '9922', '9923'])
  await page.getByRole('link', { name: /^Batches/ }).click()
  await expect(page.getByRole('radio', { name: 'Grid' })).toBeChecked()
  const heading = page.getByRole('heading', { level: 2 }).first()
  await expect(heading).toHaveText('0 timing, 0 done')

  const sam = page.locator('.fx-tile').filter({ hasText: /^Sam/ })
  await sam.click()
  await expect(heading).toHaveText('1 timing, 0 done')
  await expect(page.getByText('Started Sam')).toBeVisible()
  // The tile already shows it started, so the note does not hang around.
  await expect(page.getByText('Started Sam')).toBeHidden({ timeout: 6000 })
  await sam.click()
  await expect(heading).toHaveText('0 timing, 1 done')
})
