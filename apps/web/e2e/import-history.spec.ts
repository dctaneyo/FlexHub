import { expect, test } from '@playwright/test'
import { STATE_FILE } from './global-setup'

/** Each device in the run pastes its own names, on its own day, so it finds its own paste. */
const gridFor = (n: number) => `Fulfillment2
Fulfillment
Fulfillment
Qqa, Rory (83${n}1)6a-230p (8.00)
Qqb, Sky (83${n}2)7a-330p (8.00)`

test('a paste is kept for the account: another device sees exactly what was pasted', async ({
  page,
  browser,
}, testInfo) => {
  const tablet = testInfo.project.name === 'tablet-light'
  const day = tablet ? '2038-03-05' : '2038-03-04'
  const GRID = gridFor(tablet ? 2 : 1)
  await page.goto(`/team?day=${day}`)
  await page.getByRole('button', { name: 'Import the grid' }).click()
  await page.getByRole('dialog').getByLabel('Daily grid').fill(GRID)
  await page.getByRole('button', { name: 'Read the grid' }).click()
  await page.getByRole('button', { name: /^Add \d+ to/ }).click()
  await expect(page.getByText(/^Added/)).toBeVisible()

  // A second device, signed in to the same account.
  const other = await browser.newContext({ storageState: STATE_FILE })
  const second = await other.newPage()
  await second.goto(`/team?day=${day}`)
  await second.getByRole('button', { name: 'More for the team' }).click()
  await second.getByRole('menuitem', { name: 'Import history' }).click()
  const sheet = second.getByRole('dialog', { name: 'Import history' })
  // The day it was added to leads each entry: Fri, Mar 5.
  const entry = sheet
    .getByRole('button', { name: new RegExp(`Mar ${tablet ? 5 : 4} · 2 added`) })
    .first()
  await expect(entry).toBeVisible({ timeout: 15_000 })
  await entry.click()
  await expect(second.getByLabel('What was pasted')).toHaveValue(GRID)
  await other.close()
})
