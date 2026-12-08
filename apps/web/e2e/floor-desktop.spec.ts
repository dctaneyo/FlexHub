import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'

test.beforeEach(({ browserName }, testInfo) => {
  test.skip(
    !['desktop-light', 'tablet-light'].includes(testInfo.project.name) ||
      browserName !== 'chromium',
    'desktop and tablet only',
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
/** Three people on 6:00a to 2:30p, with the day's breaks built and the clock at 8:10. */
async function setup(page: Page, day: string, ids: [string, string, string]) {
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
  await page.getByRole('link', { name: /^Schedule/ }).click()
  await page.getByRole('button', { name: 'Build schedule' }).click()
  await expect(page.getByText('Schedule built.')).toBeVisible()
  await page.clock.runFor('01:10:00')
  await page.getByRole('link', { name: /^Floor/ }).click()
}
const tile = (page: Page, name: string) =>
  page
    .locator('.fx-tile')
    .filter({ has: page.locator('.fx-tile__name', { hasText: new RegExp(`^${name}$`) }) })
test('on a wide screen a click picks a person, and the panel beside the grid does the rest', async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop-light', 'wide screens only')
  await setup(page, '2031-12-08', ['9861', '9862', '9863'])
  const panel = page.getByRole('complementary', { name: 'Floor details' })
  await expect(panel).toBeVisible()
  // What needs doing is listed with its button, and no menu pops up anywhere.
  const sendBreak = panel.getByRole('button', { name: /^Send Break for / }).first()
  await expect(sendBreak).toBeVisible()
  await page.waitForFunction(() => document.getAnimations().length === 0)
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
  // A click picks a person: the tile is marked, and their day and actions fill the panel.
  await tile(page, 'Ren').click()
  await expect(tile(page, 'Ren')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('menu')).toHaveCount(0)
  await expect(panel.getByRole('group', { name: "Ren's day" })).toContainText('Shift ends')
  // Start timer is always the first action.
  await expect(panel.getByRole('button', { name: 'Start timer' })).toBeVisible()
  await panel.getByRole('button', { name: 'Start timer' }).click()
  await expect(tile(page, 'Ren').locator('.fx-tile__clock')).toBeVisible()
  // Clicking the running tile only picks it; stopping is a button in the panel.
  await tile(page, 'Ren').click()
  await tile(page, 'Ren').click()
  await expect(tile(page, 'Ren').locator('.fx-tile__clock')).toBeVisible()
  await panel.getByRole('button', { name: 'Stop timer' }).click()
  await expect(tile(page, 'Ren').locator('.fx-tile__clock')).toHaveCount(0)
  // A button in "Needs you" does its job in one click.
  const who = (await sendBreak.getAttribute('aria-label'))?.replace('Send Break for ', '') ?? ''
  await sendBreak.click()
  await expect(tile(page, who)).toContainText('On break, back')
})
test('on a tablet held upright, a bar says what needs you and a sheet holds the picked person', async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'tablet-light', 'tablet only')
  await setup(page, '2031-12-09', ['9871', '9872', '9873'])
  await expect(page.getByRole('complementary', { name: 'Floor details' })).toHaveCount(0)
  const bar = page.getByRole('button', { name: /^Needs you:/ })
  await expect(bar).toBeVisible()
  await bar.click()
  const list = page.getByRole('dialog', { name: 'Needs you' })
  await expect(list.getByRole('button', { name: /^Send Break for / }).first()).toBeVisible()
  await list.getByRole('button', { name: 'Close' }).click()
  // Picking a person raises a sheet with big buttons, and no menu.
  await tile(page, 'Ren').tap()
  await expect(tile(page, 'Ren')).toHaveAttribute('aria-pressed', 'true')
  const sheet = page.locator('.fx-floor__sheet')
  await expect(sheet).toBeVisible()
  await expect(sheet.getByRole('button', { name: 'Start timer' })).toBeVisible()
  const box = await sheet.getByRole('button', { name: 'Start timer' }).boundingBox()
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(56)
  await sheet.getByRole('button', { name: 'Start timer' }).tap()
  await expect(tile(page, 'Ren').locator('.fx-tile__clock')).toBeVisible()
})
