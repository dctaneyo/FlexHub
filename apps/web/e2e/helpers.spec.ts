import { expect, type Page, test } from '@playwright/test'

test.beforeEach(({ browserName }, testInfo) => {
  test.skip(testInfo.project.name !== 'phone-light' || browserName !== 'chromium', 'phone only')
})
// Made-up people: two in Fulfillment, and others from other work centers.
const GRID = `Fulfillment2
Fulfillment
Fulfillment
Aaa, Ren (7101)6a-230p (8.00)
Bbb, Sam (7102)6a-230p (8.00)
Food and Beverage2
Consumables
Consumables
Ccc, Lee (7103)6a-230p (8.00)
Dday, Moe (7104)7a-330p (8.00)
Specialty Sales1
Apparel and Accessories
Style
Ppp, Dee (7105)7a-330p (8.00)`

const importIt = async (page: Page, day: string) => {
  await page.clock.install({
    time: new Date(Number(day.slice(0, 4)), 8, Number(day.slice(8)), 9, 0),
  })
  await page.goto(`/team?day=${day}`)
  await page.getByRole('button', { name: 'Import the grid' }).click()
  const sheet = page.getByRole('dialog', { name: 'Import the daily grid' })
  await sheet.getByLabel('Daily grid').fill(GRID)
  await sheet.getByRole('button', { name: 'Read the grid' }).click()
  await page
    .getByRole('dialog', { name: 'Check the team' })
    .getByRole('button', { name: /^Add 5 to/ })
    .click()
  await expect(page.getByText(/^Added 5 to/)).toBeVisible()
}

test('someone from another work center is marked trained on their profile, and brought to the Floor', async ({
  page,
}) => {
  await importIt(page, '2031-09-26')
  await page
    .getByRole('group', { name: 'Work center' })
    .getByRole('button', { name: /^All/ })
    .click()
  // Mark Dee as trained.
  await page.getByRole('button').filter({ hasText: /^Dee/ }).click()
  await page.getByRole('dialog', { name: 'Dee' }).getByRole('button', { name: /^More/ }).click()
  await page
    .getByRole('dialog', { name: 'Dee' })
    .getByRole('button', { name: 'Edit person' })
    .click()
  const edit = page.getByRole('dialog', { name: 'Edit Dee' })
  await edit.getByRole('switch', { name: 'Fulfillment trained' }).locator('..').click()
  await edit.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('button').filter({ hasText: /^Dee/ })).toContainText(
    'Fulfillment trained',
  )
  // The Floor is Fulfillment's until someone is brought in.
  await page.getByRole('link', { name: /^Floor/ }).click()
  await expect(page.getByRole('region', { name: 'Helping from other work centers' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Floor options' }).click()
  await page.getByRole('menuitem', { name: 'Bring someone to the Floor' }).click()
  const sheet = page.getByRole('dialog', { name: 'Bring someone to the Floor' })
  // Those trained come first, each saying where they are from.
  const picks = sheet.locator('.fx-helpers__pick')
  await expect(picks.first()).toContainText('Dee')
  await expect(picks.first()).toContainText('Fulfillment trained')
  await expect(picks.first()).toContainText('Style')
  await expect(picks).toHaveCount(3)
  await sheet.getByRole('switch', { name: 'Fulfillment trained only' }).locator('..').click()
  await expect(picks).toHaveCount(1)
  await picks.first().click()
  await expect(page.getByText('Dee is on the Floor')).toBeVisible()
  const helping = page.getByRole('region', { name: 'Helping from other work centers' })
  await expect(helping).toContainText('Dee')
  // Send them back.
  await helping.locator('.fx-tile').first().click()
  await page.getByRole('dialog', { name: 'Dee' }).getByRole('button', { name: /^More/ }).click()
  await page
    .getByRole('dialog', { name: 'More for Dee' })
    .getByRole('button', { name: 'Stop helping' })
    .click()
  await expect(helping).toHaveCount(0)
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(helping).toContainText('Dee')
})

test('with nobody marked trained, the list says so', async ({ page }) => {
  await importIt(page, '2031-09-29')
  await page.getByRole('link', { name: /^Floor/ }).click()
  await page.getByRole('button', { name: 'Floor options' }).click()
  await page.getByRole('menuitem', { name: 'Bring someone to the Floor' }).click()
  const sheet = page.getByRole('dialog', { name: 'Bring someone to the Floor' })
  await sheet.getByRole('switch', { name: 'Fulfillment trained only' }).locator('..').click()
  await expect(sheet).toContainText('No one is Fulfillment trained yet.')
})
