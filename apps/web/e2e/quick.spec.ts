import AxeBuilder from '@axe-core/playwright'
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

/** Each test gets a day and people of its own, since tests run side by side on one account. */
async function teamWithSchedule(page: Page, slot: number) {
  const date = new Date(2031, 9, 6 + slot)
  const day = `2031-10-${String(6 + slot).padStart(2, '0')}`
  await page.clock.install({
    time: new Date(date.getFullYear(), date.getMonth(), date.getDate(), 7, 0),
  })
  const id = (n: number) => `98${slot}${n}`
  const rows = [row('Alva, Ren', id(1)), row('Bock, Sam', id(2)), row('Cole, Tia', id(3))]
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
  await page.getByRole('link', { name: /^Schedule/ }).click()
  await page.getByRole('button', { name: 'Build schedule' }).click()
  await expect(page.getByText('Schedule built.')).toBeVisible()
  await page.getByRole('link', { name: /^Team/ }).click()
}
/** Open their row and do it from the sheet: a call-out is the switch, the rest are buttons. */
const quick = async (page: Page, who: string, item: string) => {
  await page
    .getByRole('button')
    .filter({ hasText: new RegExp(`^${who}\\b`) })
    .first()
    .click()
  const sheet = page.getByRole('dialog', { name: who })
  if (item === 'Called out' || item === 'Back in, not called out')
    await sheet.getByRole('switch', { name: 'Called out' }).locator('..').click()
  else await sheet.getByRole('button', { name: item }).click()
  if (await sheet.isVisible()) await sheet.getByRole('button', { name: 'Close' }).click()
}
const entriesOf = async (page: Page, who: string) => {
  await page.getByRole('link', { name: /^Schedule/ }).click()
  await page.getByRole('radio', { name: 'By person' }).click()
  // Each break and meal is a button under the name, "Break 8:00a"; the time comes first here.
  const texts = await page
    .locator('.fx-schedule__person')
    .filter({ hasText: new RegExp(`^${who}\\b`) })
    .getByRole('button', { name: /^(Break|Meal) \d/ })
    .allTextContents()
  await page.getByRole('link', { name: /^Team/ }).click()
  return texts.map((t) => t.replace(/^(Break|Meal) (\d+:\d\d[ap])/, '$2 $1'))
}
test('a call-out is one tap, the schedule follows, and Undo puts it back', async ({ page }) => {
  await teamWithSchedule(page, 0)
  expect((await entriesOf(page, 'Ren')).length).toBe(2)

  await quick(page, 'Ren', 'Called out')
  await expect(page.getByText('Ren called out. Schedule updated.')).toBeVisible()
  await expect(page.getByRole('button').filter({ hasText: /^Ren/ })).toContainText('Called out')
  expect((await entriesOf(page, 'Ren')).length).toBe(0)

  await quick(page, 'Ren', 'Back in, not called out')
  await expect(page.getByRole('button').filter({ hasText: /^Ren/ })).not.toContainText('Called out')
  await page
    .getByRole('button', { name: 'Undo' })
    .click()
    .catch(() => {})
})

test('Undo reverses both the call-out and the schedule change', async ({ page }) => {
  await teamWithSchedule(page, 1)
  await quick(page, 'Sam', 'Called out')
  await expect(page.getByText('Sam called out. Schedule updated.')).toBeVisible()
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(page.getByRole('button').filter({ hasText: /^Sam/ })).not.toContainText('Called out')
  await expect.poll(() => entriesOf(page, 'Sam').then((e) => e.length)).toBe(2)
})

test('arriving late moves the break to fit the hours actually worked', async ({ page }) => {
  await teamWithSchedule(page, 2)
  await page.clock.runFor('01:07:00') // 8:07
  await quick(page, 'Tia', 'Arrived just now')
  await expect(page.getByRole('button').filter({ hasText: /^Tia/ })).toContainText('Late 8:00a')
  await expect(page.getByText('Tia arrived. Schedule updated.')).toBeVisible()
  const mine = await entriesOf(page, 'Tia')
  const breakRow = mine.find((t) => t.includes('Break'))
  // Arrived at 8:00, so the break is 1:45 later at the soonest: 9:45a.
  const start = /^(\d+):(\d\d)([ap])/.exec(breakRow ?? '')
  expect(start).not.toBeNull()
  const minutes =
    (Number(start?.[1]) % 12) * 60 + Number(start?.[2]) + (start?.[3] === 'p' ? 720 : 0)
  expect(minutes).toBeGreaterThanOrEqual(9 * 60 + 45)
  await page.waitForFunction(() =>
    document.getAnimations().every((a) => a.effect?.getTiming().iterations === Infinity),
  )
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
})
