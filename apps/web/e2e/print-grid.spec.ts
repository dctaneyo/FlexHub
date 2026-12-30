import { readFileSync } from 'node:fs'
import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'

// What is left off is remembered across days, so these take turns.
test.describe.configure({ mode: 'serial' })
test.beforeEach(({ browserName }, testInfo) => {
  test.skip(testInfo.project.name !== 'phone-light' || browserName !== 'chromium', 'phone only')
})
// Made-up people: Fulfillment, Market, and Service and Engagement with sub-centers.
const GRID = `Fulfillment3
Fulfillment
Fulfillment
Aaa, Ren (7201)6a-230p (8.00)
Bbb, Sam (7202)TL630a-3p (8.00)
Ccc, Tia (7203)8a-430p (8.00)
Food and Beverage2
Consumables
Consumables
Ddd, Lee (7204)6a-230p (8.00)
Eee, Moe (7205)mSE7a-330p (8.00)
Service and Engagement4
Service and Engagement
Checkout Advocate
Fff, Dee (7206)7a-330p (8.00)
Ggg, Kay (7207)9a-530p (8.00)
Order Pickup
Hhh, Jo (7208)7a-3p (7.50)
Service and Engagement TL
Iii, James (7209)TL8a-4p (7.50)`

const importIt = async (page: Page, day: string) => {
  const [y, m, d] = day.split('-').map(Number)
  await page.clock.install({ time: new Date(y as number, (m as number) - 1, d, 9, 0) })
  await page.goto(`/team?day=${day}`)
  await page.getByRole('button', { name: 'Import the grid' }).click()
  const sheet = page.getByRole('dialog', { name: 'Import the daily grid' })
  await sheet.getByLabel('Daily grid').fill(GRID)
  await sheet.getByRole('button', { name: 'Read the grid' }).click()
  await page
    .getByRole('dialog', { name: 'Check the team' })
    .getByRole('button', { name: /^Add 9 to/ })
    .click()
  await expect(page.getByText(/^Added 9 to/)).toBeVisible()
}
const openPrint = async (page: Page) => {
  await page.getByRole('button', { name: 'More for the team' }).click()
  await page.getByRole('menuitem', { name: 'Print the grid' }).click()
  const sheet = page.getByRole('dialog', { name: 'Print the grid' })
  // Start from everyone, whatever an earlier test left off.
  await sheet.getByRole('button', { name: 'All' }).click()
  return sheet
}

test('the grid is printed one work center at a time, down to the sub-centers, and remembered', async ({
  page,
}) => {
  await importIt(page, '2032-02-10')
  let sheet = await openPrint(page)
  await expect(sheet).toContainText('9 people on the page')
  // Each center with its count, and the ones with sub-centers show them.
  await expect(sheet.getByRole('listitem', { name: 'Service and Engagement' })).toContainText('4')
  await expect(sheet.getByRole('checkbox', { name: /Checkout Advocate/ })).toHaveAttribute(
    'aria-checked',
    'true',
  )
  await page.waitForFunction(() =>
    document.getAnimations().every((a) => a.effect?.getTiming().iterations === Infinity),
  )
  expect(await new AxeBuilder({ page }).analyze().then((r) => r.violations)).toEqual([])
  const before = await sheet.getByRole('status').textContent()
  // Everyone in Service and Engagement but the team leaders.
  await sheet.getByRole('checkbox', { name: /Checkout Advocate/ }).click()
  await sheet.getByRole('checkbox', { name: /Order Pickup/ }).click()
  await expect(sheet.getByRole('checkbox', { name: /^Service and Engagement/ })).toHaveAttribute(
    'aria-checked',
    'mixed',
  )
  await expect(sheet).toContainText('6 people on the page')
  // The type grows when there is more room.
  const after = await sheet.getByRole('status').textContent()
  const size = (text: string | null) => Number(/type about ([\d.]+)/.exec(text ?? '')?.[1])
  expect(size(after)).toBeGreaterThanOrEqual(size(before))
  // A whole center off, then Fulfillment only, then everyone again.
  await sheet.getByRole('checkbox', { name: /^Market/ }).click()
  await expect(sheet).toContainText('4 people on the page')
  await sheet.getByRole('button', { name: 'Fulfillment only' }).click()
  await expect(sheet).toContainText('3 people on the page')
  await sheet.getByRole('button', { name: 'All' }).click()
  await expect(sheet).toContainText('9 people on the page')
  // What is left off is remembered.
  await sheet.getByRole('checkbox', { name: /^Market/ }).click()
  await sheet.getByRole('button', { name: 'Close' }).click()
  // Opened again as it was left, not reset to everyone.
  await page.getByRole('button', { name: 'More for the team' }).click()
  await page.getByRole('menuitem', { name: 'Print the grid' }).click()
  sheet = page.getByRole('dialog', { name: 'Print the grid' })
  await expect(sheet.getByRole('checkbox', { name: /^Market/ })).toHaveAttribute(
    'aria-checked',
    'false',
  )
  await expect(sheet).toContainText('7 people on the page')
})

test('it makes a one page letter PDF named for the day', async ({ page }) => {
  await importIt(page, '2032-02-11')
  const sheet = await openPrint(page)
  const download = page.waitForEvent('download')
  await sheet.getByRole('button', { name: 'Download PDF' }).click()
  const file = await download
  expect(file.suggestedFilename()).toBe('Team-Grid-2032-02-11.pdf')
  const path = await file.path()
  const bytes = readFileSync(path)
  const text = bytes.toString('latin1')
  expect(text.startsWith('%PDF-')).toBe(true)
  expect((text.match(/\/Type\s*\/Page[^s]/g) ?? []).length).toBe(1)
  expect(text).toContain('/MediaBox [ 0 0 612 792 ]')
})

test('with nothing selected there is nothing to download', async ({ page }) => {
  await importIt(page, '2032-02-12')
  const sheet = await openPrint(page)
  for (const name of [/^Fulfillment/, /^Market/, /^Service and Engagement/])
    await sheet.getByRole('checkbox', { name }).click()
  await expect(sheet).toContainText('Nothing is selected')
  await expect(sheet.getByRole('button', { name: 'Download PDF' })).toBeDisabled()
})

test('someone who called out stays on the page, struck through, and is not counted', async ({
  page,
}) => {
  await importIt(page, '2032-02-13')
  await page.getByRole('button').filter({ hasText: /^Ren/ }).click()
  await page
    .getByRole('dialog', { name: 'Ren' })
    .getByRole('switch', { name: 'Called out' })
    .locator('..')
    .click()
  await page.getByRole('dialog', { name: 'Ren' }).getByRole('button', { name: 'Close' }).click()
  const sheet = await openPrint(page)
  // Nine on the grid and one is out: eight working, and Ren is still on the page.
  await expect(sheet).toContainText('8 people on the page, 1 called out')
  await expect(sheet.getByRole('listitem', { name: 'Fulfillment', exact: true })).toContainText('2')
  const download = page.waitForEvent('download')
  await sheet.getByRole('button', { name: 'Download PDF' }).click()
  const text = readFileSync(await (await download).path()).toString('latin1')
  expect((text.match(/\/Type\s*\/Page[^s]/g) ?? []).length).toBe(1)
})
