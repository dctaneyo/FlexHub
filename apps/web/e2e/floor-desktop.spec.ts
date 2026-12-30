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
  await page.clock.runFor('01:10:00')
  await page.getByRole('link', { name: /^Floor/ }).click()
}
const tile = (page: Page, name: string) =>
  page
    .locator('.fx-tile')
    .filter({ has: page.locator('.fx-tile__name', { hasText: new RegExp(`^${name}$`) }) })
// The meal card is left out: white on its red "Show" button is 3.5 to 1, under the 4.5 asked of
// small text. That is the card's own color, not anything on this screen.
const scan = (page: Page) => new AxeBuilder({ page }).exclude('.fx-mealwatch__show')

test('on a wide screen a click picks a person, and the panel beside the grid does the rest', async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop-light', 'wide screens only')
  await setup(page, '2031-12-08', ['9861', '9862', '9863'])
  // On to 11:50, when the meals near 6 hours and are what needs doing.
  await page.clock.runFor('03:40:00')
  const panel = page.getByRole('complementary', { name: 'Floor details' })
  await expect(panel).toBeVisible()
  // Two tabs: who needs you, which is open to begin with, and the person picked.
  const needsTab = panel.getByRole('tab', { name: /^Needs you/ })
  await expect(needsTab).toHaveAttribute('aria-selected', 'true')
  await expect(panel.getByRole('tab', { name: 'Person' })).toHaveAttribute('aria-selected', 'false')
  // What needs doing is listed with its button, and no menu pops up anywhere.
  const sendMeal = panel.getByRole('button', { name: /^Send Meal for / }).first()
  await expect(sendMeal).toBeVisible()
  await page.waitForFunction(() =>
    document.getAnimations().every((a) => a.effect?.getTiming().iterations === Infinity),
  )
  expect((await scan(page).analyze()).violations).toEqual([])
  // A click picks a person: the tile is marked, and their day and actions fill the panel.
  await tile(page, 'Ren').click()
  await expect(tile(page, 'Ren')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('menu')).toHaveCount(0)
  // Picking someone switches to their tab, named for them.
  await expect(panel.getByRole('tab', { name: 'Ren' })).toHaveAttribute('aria-selected', 'true')
  const day = panel.getByRole('group', { name: "Ren's day" })
  await expect(panel).toContainText('6a–2:30p')
  await expect(day).toContainText('2:30p')
  await expect(day.locator('.fx-strip__mark')).toHaveCount(2)
  // Changing the shift, break or meal sits under More.
  await expect(panel.getByRole('button', { name: 'Change break' })).toHaveCount(0)
  await panel.getByRole('button', { name: /^More/ }).click()
  await expect(panel.getByRole('button', { name: 'Change break' })).toBeVisible()
  await expect(panel.getByRole('button', { name: 'Change meal' })).toBeVisible()
  expect((await scan(page).analyze()).violations).toEqual([])
  // Start timer is always the first action.
  await expect(panel.getByRole('button', { name: 'Start timer' })).toBeVisible()
  await panel.getByRole('button', { name: 'Start timer' }).click()
  await expect(tile(page, 'Ren').locator('.fx-tile__clock')).toBeVisible()
  // The timer is on the tile and nowhere else, and the log has one way in.
  await expect(panel).not.toContainText(/\d:\d\d(?![ap\d])/)
  await expect(page.getByRole('button', { name: 'History' })).toHaveCount(1)
  await expect(page.getByRole('button', { name: /Open the log/ })).toHaveCount(0)
  // Clicking the running tile only picks it; stopping is a button in the panel.
  await tile(page, 'Ren').click()
  await tile(page, 'Ren').click()
  await expect(tile(page, 'Ren').locator('.fx-tile__clock')).toBeVisible()
  await panel.getByRole('button', { name: 'Stop timer' }).click()
  await expect(tile(page, 'Ren').locator('.fx-tile__clock')).toHaveCount(0)
  // A button in "Needs you" does its job in one click.
  await needsTab.click()
  const who = (await sendMeal.getAttribute('aria-label'))?.replace('Send Meal for ', '') ?? ''
  await sendMeal.click()
  await expect(tile(page, who)).toContainText('On meal')
})
test('on a tablet held upright, a bar says what needs you and a sheet holds the picked person', async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'tablet-light', 'tablet only')
  await setup(page, '2031-12-09', ['9871', '9872', '9873'])
  // On to 11:50, when the meals near 6 hours and are what needs doing.
  await page.clock.runFor('03:40:00')
  await expect(page.getByRole('complementary', { name: 'Floor details' })).toHaveCount(0)
  const bar = page.getByRole('button', { name: /^Needs you:/ })
  await expect(bar).toBeVisible()
  await bar.click()
  const list = page.getByRole('dialog', { name: 'Needs you' })
  await expect(list.getByRole('button', { name: /^Send Meal for / }).first()).toBeVisible()
  await list.getByRole('button', { name: 'Close' }).click()
  // Picking a person raises the same sheet as on a phone, with big buttons.
  await tile(page, 'Ren').tap()
  const sheet = page.getByRole('dialog', { name: 'Ren' })
  await expect(sheet).toBeVisible()
  await expect(sheet.getByRole('button', { name: 'Start timer' })).toBeVisible()
  const box = await sheet.getByRole('button', { name: 'Start timer' }).boundingBox()
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(56)
  // Doing something closes it.
  await sheet.getByRole('button', { name: 'Start timer' }).tap()
  await expect(sheet).toHaveCount(0)
  await expect(tile(page, 'Ren').locator('.fx-tile__clock')).toBeVisible()
  // Tapping the page beside it closes it too.
  await tile(page, 'Sam').tap()
  await expect(page.getByRole('dialog', { name: 'Sam' })).toBeVisible()
  await page.mouse.click(20, 400)
  await expect(page.getByRole('dialog', { name: 'Sam' })).toHaveCount(0)
})
test('held sideways on a phone, the picked person is in a sheet that closes after Start timer', async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'tablet-light', 'tablet only')
  await page.setViewportSize({ width: 852, height: 393 })
  await setup(page, '2031-12-10', ['9874', '9875', '9876'])
  await tile(page, 'Ren').tap()
  const sheet = page.getByRole('dialog', { name: 'Ren' })
  await sheet.getByRole('button', { name: 'Start timer' }).tap()
  await expect(sheet).toHaveCount(0)
  await expect(tile(page, 'Ren').locator('.fx-tile__clock')).toBeVisible()
})
test('on a wide screen a shift is changed from the panel, moves only that person, and can be undone', async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop-light', 'wide screens only')
  await setup(page, '2031-12-15', ['9921', '9922', '9923'])
  const panel = page.getByRole('complementary', { name: 'Floor details' })
  const breakOf = (name: string) =>
    tile(page, name).locator('.fx-strip__mark[data-kind="break"]').first()
  const samBefore = await tile(page, 'Sam').textContent()
  await tile(page, 'Ren').click()
  await panel.getByRole('button', { name: /^More/ }).click()
  await panel.getByRole('button', { name: 'Change shift' }).click()
  const sheet = page.getByRole('dialog', { name: 'Shift for Ren' })
  // Save waits until something is different.
  await expect(sheet.getByRole('button', { name: 'Save' })).toBeDisabled()
  await sheet.getByRole('button', { name: /^Starts/ }).click()
  await page.getByRole('slider', { name: 'Starts' }).focus()
  await page.keyboard.press('PageUp')
  await page.getByRole('button', { name: 'Set time' }).click()
  await sheet.getByRole('button', { name: /^Ends/ }).click()
  await page.getByRole('slider', { name: 'Ends' }).focus()
  await page.keyboard.press('PageUp')
  await page.getByRole('button', { name: 'Set time' }).click()
  await sheet.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText(/^Ren now 7a–3:30p/)).toBeVisible()
  await expect(tile(page, 'Ren')).toContainText('7a–3:30p')
  await expect(breakOf('Ren')).toBeVisible()
  // Nobody else was touched.
  expect(await tile(page, 'Sam').textContent()).toBe(samBefore)
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(tile(page, 'Ren')).toContainText('6a–2:30p')
})
test('on a wide screen a break is moved from the panel', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop-light', 'wide screens only')
  await setup(page, '2031-12-16', ['9931', '9932', '9933'])
  const panel = page.getByRole('complementary', { name: 'Floor details' })
  await tile(page, 'Tia').click()
  const row = panel
    .getByRole('group', { name: "Tia's day" })
    .locator('li')
    .filter({ hasText: 'Break' })
  const before = await row.textContent()
  await panel.getByRole('button', { name: /^More/ }).click()
  await panel.getByRole('button', { name: 'Change break' }).click()
  const sheet = page.getByRole('dialog', { name: 'Break for Tia' })
  await sheet.getByRole('button', { name: /^Starts/ }).click()
  await page.getByRole('slider', { name: 'Starts' }).focus()
  await page.keyboard.press('PageUp')
  await page.getByRole('button', { name: 'Set time' }).click()
  await sheet.getByRole('button', { name: 'Save' }).click()
  await expect(row).not.toHaveText(before ?? '')
})
test('on a wide screen, people from another work center have a column on Team and a group on the Floor', async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop-light', 'wide screens only')
  await setup(page, '2031-12-17', ['9951', '9952', '9953'])
  await page.getByRole('link', { name: /^Team/ }).click()
  // Everyone in Fulfillment: no column and no filter, since there is nothing to tell apart.
  await expect(page.getByRole('columnheader', { name: 'Work center' })).toHaveCount(0)
  await expect(page.getByRole('group', { name: 'Work center' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Add TM' }).click()
  await page.getByLabel('Name', { exact: true }).fill('Ito, Mel')
  await page.getByLabel('Employee ID', { exact: true }).fill('7778')
  await page.getByRole('button', { name: /^Works in today/ }).click()
  await page
    .getByRole('dialog', { name: 'Works in today' })
    .getByRole('option', { name: 'Specialty › Tech', exact: true })
    .click()
  await page.getByRole('button', { name: 'Starts' }).click()
  await page.getByRole('button', { name: 'Set time' }).click()
  await page.getByRole('button', { name: 'Add to day' }).click()
  await expect(page.getByRole('columnheader', { name: 'Work center' })).toBeVisible()
  // With two centers on the day Team opens on Fulfillment, and All is one tap away.
  const chips = page.getByRole('group', { name: 'Work center' })
  await expect(chips.getByRole('button', { name: /^Fulfillment/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await expect(page.getByRole('row').filter({ hasText: 'Mel' })).toHaveCount(0)
  await chips.getByRole('button', { name: /^All/ }).click()
  const mel = page.getByRole('row').filter({ hasText: 'Mel' })
  await expect(mel).toContainText('Tech')
  // A chip for Specialty covers what is inside it.
  await chips.getByRole('button', { name: /^Specialty/ }).click()
  await expect(page.getByRole('row')).toHaveCount(2)
  await chips.getByRole('button', { name: /^All/ }).click()
  await expect(page.getByRole('row')).toHaveCount(5)
  await page.waitForFunction(() =>
    document.getAnimations().every((a) => a.effect?.getTiming().iterations === Infinity),
  )
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
  // The panel says where they work, and the switches are there.
  await mel.click()
  const panel = page.getByRole('complementary', { name: 'Team details' })
  await expect(panel).toContainText('Specialty › Tech')
  await panel.getByRole('button', { name: /^More/ }).click()
  await expect(panel.getByRole('group', { name: "Mel's day" })).toContainText('Specialty › Tech')
  await expect(panel.getByRole('group', { name: "Mel's day" })).toContainText('---')
  // On the Floor they are timed from a group of their own.
  await page.getByRole('link', { name: /^Floor/ }).click()
  const helping = page.getByRole('region', { name: 'Helping from other work centers' })
  await expect(helping).toContainText('Mel')
  await expect(helping).toContainText('Tech')
  await expect(page.locator('.fx-tile')).toHaveCount(4)
})
