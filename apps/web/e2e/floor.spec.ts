import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'

test.beforeEach(({ browserName }, testInfo) => {
  test.skip(
    testInfo.project.name !== 'phone-light' || browserName !== 'chromium',
    'phone-light only',
  )
})
const ids = [
  { day: '2031-12-02', ids: ['9801', '9802', '9803'] },
  { day: '2031-12-03', ids: ['9811', '9812', '9813'] },
  { day: '2031-12-04', ids: ['9821', '9822', '9823'] },
]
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
/** Three people on 6:00a to 2:30p, 7:00 by the clock, with the day's breaks and meals built. */
async function setup(page: Page, which: 0 | 1 | 2) {
  const { day, ids: who } = ids[which] as (typeof ids)[number]
  await page.clock.install({ time: new Date(2031, 11, 2 + which, 7, 0) })
  const rows = [
    row('Alva, Ren', who[0] as string),
    row('Bock, Sam', who[1] as string),
    row('Cole, Tia', who[2] as string),
  ]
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
}
const tile = (page: Page, name: string) =>
  page
    .locator('.fx-tile')
    .filter({ has: page.locator('.fx-tile__name', { hasText: new RegExp(`^${name}$`) }) })
test('the floor says what is coming, sends people out and brings them back', async ({ page }) => {
  await setup(page, 0)
  // Early on, tiles are just names.
  await page.getByRole('link', { name: /^Floor/ }).click()
  await expect(tile(page, 'Ren')).toHaveText('Ren')
  // Just after 8:00 the first break is due and the next ones are close.
  await page.clock.runFor('01:10:00')
  const due = page.locator('.fx-tile', { hasText: 'Break due' }).first()
  await expect(due).toBeVisible()
  const who = (await due.locator('.fx-tile__name').textContent()) ?? ''
  await expect(
    page.locator('.fx-tile', { hasText: /Break soon @ \d+:\d\d[ap]/ }).first(),
  ).toBeVisible()
  await page.waitForFunction(() => document.getAnimations().length === 0)
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
  // One tap on a name offers the two likeliest things, and the rest behind More.
  await due.click()
  await expect(page.getByRole('menuitem', { name: 'Start timer' })).toBeVisible()
  await expect(page.getByRole('menuitem', { name: 'More…' })).toBeVisible()
  await page.getByRole('menuitem', { name: 'Send Break' }).click()
  await expect(page.getByText(`${who} break taken`)).toBeVisible()
  await expect(tile(page, who)).toContainText('On break, back')
  await expect(tile(page, who)).toHaveAttribute('data-away', 'true')
  // Back from the break: the tile goes quiet, and Undo puts the break back out.
  await tile(page, who).click()
  await expect(page.getByRole('menuitem', { name: 'Send Break' })).toHaveCount(0)
  await page.getByRole('menuitem', { name: 'Back from break' }).click()
  await expect(tile(page, who)).not.toContainText('On break')
  await expect(page.getByText(`${who} is back from break`)).toBeVisible()
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(tile(page, who)).toContainText('On break, back')
})
test('a break that was missed can be marked taken, and someone can be sent home or called out', async ({
  page,
}) => {
  await setup(page, 1)
  await page.getByRole('link', { name: /^Floor/ }).click()
  await page.clock.runFor('01:10:00')
  const due = page.locator('.fx-tile', { hasText: 'Break due' }).first()
  await expect(due).toBeVisible()
  const who = (await due.locator('.fx-tile__name').textContent()) ?? ''
  // Marking it taken after the fact does not send them on a break.
  await due.click()
  await page.getByRole('menuitem', { name: 'More…' }).click()
  await expect(page.getByRole('menuitem', { name: 'Went home' })).toBeVisible()
  await expect(page.getByRole('menuitem', { name: 'Called out' })).toBeVisible()
  await page.getByRole('menuitem', { name: 'Break already taken' }).click()
  await expect(tile(page, who)).not.toContainText('Break due')
  await expect(tile(page, who)).not.toContainText('On break')
  // Called out: they come off the floor, and Undo brings them back.
  await tile(page, who).click()
  await page.getByRole('menuitem', { name: 'More…' }).click()
  await page.getByRole('menuitem', { name: 'Called out' }).click()
  await expect(tile(page, who)).toHaveCount(0)
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(tile(page, who)).toBeVisible()
  // Went home: their shift ends at the next quarter hour, which the tile says, and then they leave.
  await tile(page, who).click()
  await page.getByRole('menuitem', { name: 'More…' }).click()
  await page.getByRole('menuitem', { name: 'Went home' }).click()
  await expect(tile(page, who)).toContainText('Shift ends @')
  await page.clock.runFor('00:16:00')
  await expect(tile(page, who)).toHaveCount(0)
})
test('the menu shows the whole day, and a break missed an hour ago is asked about and can be skipped', async ({
  page,
}) => {
  await setup(page, 2)
  await page.getByRole('link', { name: /^Floor/ }).click()
  await page.clock.runFor('01:10:00')
  const due = page.locator('.fx-tile', { hasText: 'Break due' }).first()
  await expect(due).toBeVisible()
  // Tapping a name shows their break, meal and when the shift ends, above the choices.
  await due.click()
  const day = page.getByRole('group', { name: /'s day$/ })
  await expect(day).toContainText('Break')
  await expect(day).toContainText('Meal')
  await expect(day).toContainText('Shift ends')
  await expect(day).toContainText('2:30p')
  await page.keyboard.press('Escape')
  // An hour later that break is no longer "due": the tile asks, and the menu can skip it.
  await page.clock.runFor('01:00:00')
  const asked = page.locator('.fx-tile', { hasText: 'Break missed?' }).first()
  await expect(asked).toBeVisible()
  const who = (await asked.locator('.fx-tile__name').textContent()) ?? ''
  await expect(asked).not.toHaveAttribute('data-flag', 'due')
  await asked.click()
  await page.getByRole('menuitem', { name: 'More…' }).click()
  await page.getByRole('menuitem', { name: 'Skip break' }).click()
  await expect(page.getByText(`${who} break skipped`)).toBeVisible()
  await expect(tile(page, who)).not.toContainText('Break missed?')
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(tile(page, who)).toContainText('Break missed?')
})
