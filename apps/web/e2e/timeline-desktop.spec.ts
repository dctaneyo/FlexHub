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
/** Three people on 6:00a to 2:30p, with the clock at 7:00, and the day built unless told not to. */
async function setup(page: Page, day: string, ids: [string, string, string], build = true) {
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
  if (build) {
    await page.getByRole('link', { name: /^Schedule/ }).click()
    await page.getByRole('button', { name: 'Build schedule' }).click()
    await expect(page.getByText('Schedule built.')).toBeVisible()
  }
}
const blocks = (page: Page) => page.locator('.fx-timeline__block')
test('the schedule is a timeline: people down, hours across, blocks you can open and drag', async ({
  page,
}, testInfo) => {
  // The tablet and the desktop share a server, so each gets its own day and people.
  const tablet = testInfo.project.name === 'tablet-light'
  await setup(
    page,
    tablet ? '2031-12-19' : '2031-12-18',
    tablet ? ['9964', '9965', '9966'] : ['9961', '9962', '9963'],
  )
  await page.getByRole('link', { name: /^Schedule/ }).click()
  await expect(page.getByRole('radio', { name: 'Timeline' })).toBeChecked()
  const timeline = page.getByRole('list', { name: 'Breaks and meals by person' })
  await expect(timeline.getByRole('listitem')).toHaveCount(3)
  // A break and a meal each, and the minute it is now.
  await expect(blocks(page)).toHaveCount(6)
  await expect(page.locator('.fx-timeline__now')).toBeVisible()
  await page.waitForFunction(() => document.getAnimations().length === 0)
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
  // Click opens the same sheet as before.
  const first = blocks(page).filter({ hasText: 'Break, 15 min' }).first()
  await first.click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.getByRole('button', { name: 'Close' }).click()
  if (testInfo.project.name !== 'desktop-light') return
  // A mouse drags a block to a new time: it is kept there, and Undo puts it back.
  const before = await first.textContent()
  const box = await first.boundingBox()
  if (!box) throw new Error('no block')
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2 + 60, box.y + box.height / 2, { steps: 6 })
  await page.mouse.up()
  await expect(page.getByText(/break moved to /)).toBeVisible()
  await expect(page.getByText('Kept')).toHaveCount(1)
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(blocks(page).filter({ hasText: 'Break, 15 min' }).first()).toHaveText(before ?? '')
})
test('a meal is on the schedule even when the day was never built', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop-light', 'one screen is enough')
  await setup(page, '2031-12-17', ['9981', '9982', '9983'], false)
  // Four hours in: nobody built a schedule, and each person now has the meal they owe.
  await page.clock.runFor('03:05:00')
  await page.getByRole('link', { name: /^Schedule/ }).click()
  await expect(blocks(page).filter({ hasText: 'Meal, 30 min' })).toHaveCount(3)
  await expect(blocks(page).filter({ hasText: 'Break, 15 min' })).toHaveCount(0)
})
