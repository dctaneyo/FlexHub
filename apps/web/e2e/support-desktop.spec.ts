import { expect, type Page, test } from '@playwright/test'

test.beforeEach(({ browserName }, testInfo) => {
  test.skip(
    !['phone-light', 'desktop-light'].includes(testInfo.project.name) || browserName !== 'chromium',
    'a phone and a desktop are enough',
  )
})
// Made-up people, both in Fulfillment.
const GRID = `Fulfillment2
Fulfillment
Fulfillment
Aaa, Ren (7201)6a-230p (8.00)
Bbb, Sam (7202)6a-230p (8.00)`
const importIt = async (page: Page, day: string) => {
  await page.clock.install({
    time: new Date(
      Number(day.slice(0, 4)),
      Number(day.slice(5, 7)) - 1,
      Number(day.slice(8)),
      9,
      0,
    ),
  })
  await page.goto(`/team?day=${day}`)
  await page.getByRole('button', { name: 'Import the grid' }).click()
  const sheet = page.getByRole('dialog', { name: 'Import the daily grid' })
  await sheet.getByLabel('Daily grid').fill(GRID)
  await sheet.getByRole('button', { name: 'Read the grid' }).click()
  await page
    .getByRole('dialog', { name: 'Check the team' })
    .getByRole('button', { name: /^Add 2 to/ })
    .click()
  await expect(page.getByText(/^Added 2 to/)).toBeVisible()
}
test('a team member is taken off batches for a task, a typed task or a work center, and comes back', async ({
  page,
}, testInfo) => {
  const phone = testInfo.project.name === 'phone-light'
  const day = phone ? '2031-10-14' : '2031-10-15'
  // Settings are shared by every test, so each screen types its own task.
  const task = phone ? 'Pallet pulls' : 'Cart runs'
  const shortTask = phone ? 'Pallets' : 'Carts'
  await importIt(page, day)
  await page.getByRole('link', { name: /^Floor/ }).click()
  const onFloor = page.locator('.fx-stat').filter({ hasText: 'On the floor' })
  await expect(onFloor).toContainText('2')
  const tile = (name: string) =>
    page.locator('.fx-tile').filter({ has: page.getByText(name, { exact: true }) })
  // Their panel: a sheet on a phone, the panel beside the grid on a desktop. On a phone More is
  // a sheet of its own on top.
  const panel = (name: string) =>
    phone
      ? page.getByRole('dialog', { name })
      : page.getByRole('complementary', { name: 'Floor details' })
  const offBatches = async (name: string) => {
    await tile(name).click()
    await panel(name).getByRole('button', { name: /^More/ }).click()
    const more = phone ? page.getByRole('dialog', { name: `More for ${name}` }) : panel(name)
    await more.getByRole('button', { name: 'Off batches…' }).click()
    return page.getByRole('dialog', { name: `${name} is off batches for` })
  }
  // A task from the list.
  let pick = await offBatches('Ren')
  await expect(pick.getByRole('option', { name: 'Fulfillment', exact: true })).toHaveCount(0)
  await pick.getByRole('option', { name: 'Freight', exact: true }).click()
  await expect(page.getByText('Ren is off batches: Freight')).toBeVisible()
  // A sash across the tile says what, and they are not counted on the floor.
  await expect(tile('Ren').locator('.fx-tile__sash')).toHaveText('Freight')
  await expect(tile('Ren')).toHaveAttribute('aria-label', /Off batches: Freight/)
  await expect(onFloor).toContainText('1')
  // Something typed, which is kept on the task list for next time.
  pick = await offBatches('Sam')
  await pick.getByLabel('Something else').fill(task)
  await pick.getByRole('button', { name: 'Start' }).click()
  await expect(tile('Sam').locator('.fx-tile__sash')).toHaveText(task)
  await expect(onFloor).toContainText('0')
  // A short name set in Settings goes on the sash.
  await page.goto('/settings')
  const tasks = page.getByRole('region', { name: 'Tasks' })
  await expect(tasks).toContainText(task)
  await tasks.getByRole('button', { name: `${task}. Change short name` }).click()
  const short = page.getByRole('dialog', { name: 'Short name' })
  await short.getByLabel('Short name').fill(shortTask)
  await short.getByRole('button', { name: 'Save' }).click()
  await expect(tasks).toContainText(shortTask)
  await page.goto(`/floor?day=${day}`)
  await expect(tile('Sam').locator('.fx-tile__sash')).toHaveText(shortTask)
  // While off batches, no batch timer starts for them, and the way back is the first thing.
  await page.clock.runFor('01:45:00')
  await tile('Ren').click()
  const away = panel('Ren').getByRole('group', { name: 'Off batches' })
  await expect(away).toContainText('Freight since 9:00a')
  await expect(panel('Ren').getByRole('button', { name: 'Start timer' })).toHaveCount(0)
  await away.getByRole('button', { name: 'Back to batches' }).click()
  await expect(page.getByText('Ren is back on batches')).toBeVisible()
  await expect(tile('Ren').locator('.fx-tile__sash')).toHaveCount(0)
  await expect(onFloor).toContainText('1')
  // Their day keeps what and when.
  if (phone) await tile('Ren').click()
  await expect(panel('Ren').getByText('Off batches: Freight 9:00a–10:45a')).toBeVisible()
  if (phone) await page.keyboard.press('Escape')
  // So does the Daily Plan.
  await page.getByRole('link', { name: /^Schedule/ }).click()
  await page.getByRole('button', { name: 'Build schedule' }).click()
  await expect(page.getByText('Schedule built.')).toBeVisible()
  await page.getByRole('radio', { name: 'Plan' }).click()
  await expect(
    page.getByText(`Off batches: Ren: Freight 9:00a–10:45a; Sam: ${task} since`, { exact: false }),
  ).toBeVisible()
  // History is the one place for all of it: each stretch can have its times changed, or go.
  await page.getByRole('link', { name: /^Floor/ }).click()
  await page.getByRole('button', { name: 'History', exact: true }).click()
  const history = page.getByRole('dialog', { name: 'History' })
  const off = history.getByRole('region', { name: 'Off batches' })
  await expect(off.getByRole('button', { name: /^Ren Freight 9:00a–10:45a/ })).toBeVisible()
  await off.getByRole('button', { name: /^Ren Freight/ }).click()
  const stint = page.getByRole('dialog', { name: 'Ren, Freight' })
  await stint.getByRole('button', { name: /^Ended/ }).click()
  await page.getByRole('slider', { name: 'Ended' }).focus()
  await page.keyboard.press('PageDown')
  await page.getByRole('button', { name: 'Set time' }).click()
  await stint.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText("Changed Ren's times")).toBeVisible()
  await expect(off.getByRole('button', { name: /^Ren Freight 9:00a–9:45a/ })).toBeVisible()
  // Deleting the one still going puts them back on batches.
  await off.getByRole('button', { name: new RegExp(`^Sam ${task} since`) }).click()
  await page
    .getByRole('dialog', { name: `Sam, ${task}` })
    .getByRole('button', { name: 'Delete' })
    .click()
  await expect(page.getByText(`Deleted Sam's ${task}`)).toBeVisible()
  await expect(off.getByRole('button', { name: /^Sam/ })).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(tile('Sam').locator('.fx-tile__sash')).toHaveCount(0)
  await expect(onFloor).toContainText('2')
})
