import { expect, test } from '@playwright/test'

test('with no team yet, Import and Add TM are at the top, above the notice', async ({ page }) => {
  await page.route('**/api/import/status', (route) => route.fulfill({ json: { available: true } }))
  await page.goto('/team?day=2032-09-01')
  const notice = page.getByRole('heading', { name: 'No team added yet' })
  await expect(notice).toBeVisible()
  const importButton = await page.getByRole('button', { name: 'Import from photos' }).boundingBox()
  const add = await page.getByRole('button', { name: 'Add TM' }).boundingBox()
  const text = await notice.boundingBox()
  expect(importButton?.y).toBeLessThan(text?.y ?? 0)
  expect(add?.y).toBeLessThan(text?.y ?? 0)
  // Side by side on the left, as when there is a team.
  expect(Math.abs((importButton?.y ?? 0) - (add?.y ?? 99))).toBeLessThan(4)
  expect(importButton?.x).toBeLessThan(add?.x ?? 0)
})
