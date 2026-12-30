import { expect, test } from '@playwright/test'

test('with no team yet, Import and Add TM are at the top, above the notice', async ({ page }) => {
  await page.route('**/api/import/status', (route) => route.fulfill({ json: { available: true } }))
  await page.goto('/team?day=2032-09-01')
  const notice = page.getByRole('heading', { name: 'No team added yet' })
  await expect(notice).toBeVisible()
  const importButton = await page.getByRole('button', { name: 'Import the grid' }).boundingBox()
  const add = await page.getByRole('button', { name: 'Add TM' }).boundingBox()
  const text = await notice.boundingBox()
  expect(importButton?.y).toBeLessThan(text?.y ?? 0)
  expect(add?.y).toBeLessThan(text?.y ?? 0)
  // Side by side on the left, as when there is a team.
  expect(Math.abs((importButton?.y ?? 0) - (add?.y ?? 99))).toBeLessThan(4)
  expect(importButton?.x).toBeLessThan(add?.x ?? 0)
})
test('on Schedule and Notes with nothing yet, the button leads and the notice follows', async ({
  page,
}) => {
  await page.goto('/schedule?day=2032-09-02')
  const go = await page.getByRole('button', { name: 'Go to Team' }).boundingBox()
  const nothing = await page.getByRole('heading', { name: 'No schedule yet' }).boundingBox()
  expect(go?.y).toBeLessThan(nothing?.y ?? 0)
  // Tasks carry forward from earlier days, so this is a day before every other test's.
  await page.goto('/notes?day=2029-06-02')
  const heading = page.getByRole('heading', { name: 'No notes today' })
  // A phone or tablet has the note bar under the notice; a computer has the line at the top.
  const bar = page.getByRole('button', { name: 'Write a note' })
  test.skip((await bar.count()) === 0, 'the line is already open here')
  await expect(heading).toBeVisible()
  expect((await bar.boundingBox())?.y).toBeGreaterThan((await heading.boundingBox())?.y ?? 0)
})
