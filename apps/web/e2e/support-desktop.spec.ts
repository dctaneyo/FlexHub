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
test('a team member goes to support another work center from their tile, and comes back', async ({
  page,
}, testInfo) => {
  const phone = testInfo.project.name === 'phone-light'
  await importIt(page, phone ? '2031-10-14' : '2031-10-15')
  await page.getByRole('link', { name: /^Floor/ }).click()
  const onFloor = page.locator('.fx-stat').filter({ hasText: 'On the floor' })
  await expect(onFloor).toContainText('2')
  const ren = page.locator('.fx-tile').filter({ has: page.getByText('Ren', { exact: true }) })
  // Their panel: a sheet on a phone, the panel beside the grid on a desktop.
  const panel = phone
    ? page.getByRole('dialog', { name: 'Ren' })
    : page.getByRole('complementary', { name: 'Floor details' })
  await ren.click()
  await panel.getByRole('button', { name: /^More/ }).click()
  await panel.getByRole('button', { name: 'Support a work center' }).click()
  const pick = page.getByRole('dialog', { name: 'Ren supports' })
  await expect(pick.getByRole('option', { name: 'Fulfillment', exact: true })).toHaveCount(0)
  await pick.getByRole('option', { name: 'Market', exact: true }).click()
  await expect(page.getByText('Ren is supporting Market')).toBeVisible()
  // A sash across the tile says where, and they are not counted on the floor.
  await expect(ren.locator('.fx-tile__sash')).toHaveText('Market')
  await expect(ren).toHaveAttribute('aria-label', /Supporting Market/)
  await expect(onFloor).toContainText('1')
  // While supporting, no batch timer starts for them, and the way back is the first thing.
  await page.clock.runFor('01:45:00')
  if (phone) await ren.click()
  const supporting = panel.getByRole('group', { name: 'Supporting' })
  await expect(supporting).toContainText('Market since 9:00a')
  await expect(panel.getByRole('button', { name: 'Start timer' })).toHaveCount(0)
  await supporting.getByRole('button', { name: 'Back to Fulfillment' }).click()
  await expect(page.getByText('Ren is back to Fulfillment')).toBeVisible()
  await expect(ren.locator('.fx-tile__sash')).toHaveCount(0)
  await expect(onFloor).toContainText('2')
  // Their day keeps where and when.
  if (phone) await ren.click()
  await expect(panel.getByText('Supported Market 9:00a–10:45a')).toBeVisible()
  if (phone) await page.keyboard.press('Escape')
  // So does the Daily Plan.
  await page.getByRole('link', { name: /^Schedule/ }).click()
  await page.getByRole('button', { name: 'Build schedule' }).click()
  await expect(page.getByText('Schedule built.')).toBeVisible()
  await page.getByRole('radio', { name: 'Plan' }).click()
  await expect(page.getByText('Supported: Ren: Market 9:00a–10:45a')).toBeVisible()
})
