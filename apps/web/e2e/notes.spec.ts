import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'

const DAY1 = '2031-06-10'
test.beforeEach(({ browserName }, testInfo) => {
  test.skip(
    testInfo.project.name !== 'phone-light' || browserName !== 'chromium',
    'phone-light only',
  )
})

const line = (page: Page) => page.getByRole('textbox', { name: 'Note' })
const chip = (page: Page, group: 'About' | 'Type', name: string) =>
  page.getByRole('group', { name: group }).getByRole('button', { name })
const save = (page: Page) => page.getByRole('button', { name: 'Save', exact: true })
const done = (page: Page) => page.getByRole('button', { name: 'Done', exact: true })
async function writeNote(
  page: Page,
  text: string,
  options: { task?: boolean; pin?: boolean; kind?: string } = {},
) {
  await page.getByRole('button', { name: 'Write a note' }).click()
  // The line has the cursor at once, so the keyboard is up.
  await expect(line(page)).toBeFocused()
  await line(page).fill(text)
  const on = async (name: string) => {
    const c = chip(page, 'Type', name)
    if ((await c.getAttribute('aria-pressed')) !== 'true') await c.click()
    await expect(c).toHaveAttribute('aria-pressed', 'true')
  }
  if (options.kind) await on(options.kind)
  if (options.task) await on('Task')
  if (options.pin) await on('Pin')
  await save(page).click()
  await expect(line(page)).toHaveValue('')
  await done(page).click()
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
  await line(page).fill('Second draft')
  await save(page).click()
  await expect(page.getByText('Note saved')).toBeVisible()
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

test('on a note already written, Task and Pin change it at once, and Done keeps new words', async ({
  page,
}) => {
  await page.goto('/notes?day=2030-02-05')
  await writeNote(page, 'Sweep the back dock')
  const note = item(page, 'Sweep the back dock')
  const open = () => note.getByRole('button', { name: /Sweep the back dock/ }).click()
  await open()
  // No Save needed: the note in the list follows each tap, on and off again.
  for (const [button, tag] of [
    ['Task', 'Task'],
    ['Pin', 'Pinned'],
    ['Coaching', 'Coaching'],
  ] as const) {
    await chip(page, 'Type', button).click()
    await expect(chip(page, 'Type', button)).toHaveAttribute('aria-pressed', 'true')
    await expect(note).toContainText(tag)
    await chip(page, 'Type', button).click()
    await expect(chip(page, 'Type', button)).toHaveAttribute('aria-pressed', 'false')
    await expect(note).not.toContainText(tag)
  }
  await chip(page, 'Type', 'Pin').click()
  await done(page).click()
  await expect(note).toContainText('Pinned')
  // New words are kept by Done, and by picking another note; Escape lets them go.
  await open()
  await line(page).fill('Sweep the back dock at 2')
  await done(page).click()
  await expect(note).toContainText('Sweep the back dock at 2')
  await expect(note).toContainText('Pinned')
  await open()
  await line(page).fill('Never mind')
  await line(page).press('Escape')
  await expect(note).toContainText('Sweep the back dock at 2')
})
test('will not save an empty note', async ({ page }) => {
  // Open tasks carry forward, so this is a day before any other test writes one.
  await page.goto('/notes?day=2028-06-30')
  await page.getByRole('button', { name: 'Write a note' }).click()
  await expect(save(page)).toBeDisabled()
  await line(page).fill('   ')
  await line(page).press('Enter')
  await done(page).click()
  await expect(page.getByRole('heading', { name: 'No notes today' })).toBeVisible()
})
