import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'

const DAY1 = '2031-06-10'
test.beforeEach(({ browserName }, testInfo) => {
  test.skip(
    testInfo.project.name !== 'phone-light' || browserName !== 'chromium',
    'phone-light only',
  )
})

async function writeNote(
  page: Page,
  text: string,
  options: { task?: boolean; pin?: boolean; kind?: string } = {},
) {
  await page.getByRole('button', { name: 'New note' }).click()
  await page.getByLabel('Note', { exact: true }).fill(text)
  if (options.kind) {
    await page.getByRole('button', { name: /^Type/ }).click()
    await page.getByRole('option', { name: options.kind }).click()
  }
  if (options.task) await page.getByRole('switch', { name: /Task/ }).locator('..').click()
  if (options.pin) await page.getByRole('switch', { name: /Pin/ }).locator('..').click()
  await page.getByRole('button', { name: 'Save', exact: true }).click()
}
const item = (page: Page, text: string) => page.getByRole('listitem').filter({ hasText: text })

test('writes notes, carries pinned notes and open tasks to the next day, and lets go of finished ones', async ({
  page,
}) => {
  await page.goto(`/notes?day=${DAY1}`)
  await expect(page.getByRole('heading', { name: 'No notes today' })).toBeVisible()

  await writeNote(page, 'Charge the pallet jack batteries', { task: true })
  await writeNote(page, 'Great job on the dock reset', { kind: 'Recognition', pin: true })
  await writeNote(page, 'Walked the floor at 10')
  await expect(item(page, 'pallet jack')).toContainText('Task')
  await expect(item(page, 'dock reset')).toContainText('Recognition')
  await expect(item(page, 'dock reset')).toContainText('Pinned')
  // The tags come first, and the note itself is under them.
  const tags = await item(page, 'dock reset').locator('.fx-notes__meta').boundingBox()
  const text = await item(page, 'dock reset').locator('.fx-notes__text').boundingBox()
  expect(tags?.y).toBeLessThan(text?.y ?? 0)

  // The next day: the task and the pinned note come forward; the plain note does not.
  await page.getByRole('button', { name: 'Next day' }).click()
  await expect(page.getByRole('heading', { name: 'Still open' })).toBeVisible()
  await expect(item(page, 'pallet jack')).toContainText(/from Jun 10/)
  await expect(item(page, 'dock reset')).toBeVisible()
  await expect(item(page, 'Walked the floor')).toHaveCount(0)
  await page.waitForFunction(() => document.getAnimations().length === 0)
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])

  // Finishing the task releases it from later days, and it stays on its own day as done.
  await page.getByRole('button', { name: 'Mark task done' }).click()
  await expect(item(page, 'pallet jack')).toHaveCount(0)
  await page.getByRole('button', { name: 'Next day' }).click()
  await expect(item(page, 'pallet jack')).toHaveCount(0)
  await expect(item(page, 'dock reset')).toBeVisible()
  await page.getByRole('button', { name: 'Previous day' }).click()
  await page.getByRole('button', { name: 'Previous day' }).click()
  await expect(item(page, 'pallet jack')).toContainText('Done')
  await expect(page.getByRole('button', { name: 'Reopen task' })).toBeVisible()
})

test('edits and deletes a note, and undo brings it back', async ({ page }) => {
  await page.goto('/notes?day=2030-01-05')
  await writeNote(page, 'First draft')
  await item(page, 'First draft')
    .getByRole('button', { name: /First draft/ })
    .click()
  await page.getByLabel('Note', { exact: true }).fill('Second draft')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(item(page, 'Second draft')).toBeVisible()
  await expect(item(page, 'First draft')).toHaveCount(0)

  await item(page, 'Second draft')
    .getByRole('button', { name: /Second draft/ })
    .click()
  await page.getByRole('button', { name: 'Delete note' }).click()
  await expect(page.getByRole('heading', { name: 'No notes today' })).toBeVisible()
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(item(page, 'Second draft')).toBeVisible()
})

test('will not save an empty note', async ({ page }) => {
  await page.goto('/notes?day=2031-06-30')
  await page.getByRole('button', { name: 'New note' }).click()
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByText('Write something first.')).toBeVisible()
})
