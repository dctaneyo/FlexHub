import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'

const DAY1 = '2031-06-10'

test.beforeEach(({ browserName }, testInfo) => {
  test.skip(
    testInfo.project.name !== 'phone-light' || browserName !== 'chromium',
    'phone-light only',
  )
})

/** The day's own lines: open tasks from other tests' days are carried above them. */
const lines = (page: Page) =>
  page.locator('[aria-labelledby="today-h"]').getByRole('textbox', { name: 'Note' })
const cursor = (page: Page) => page.locator('[data-line]:focus')
const item = (page: Page, text: string) => page.getByRole('listitem').filter({ hasText: text })
const tool = (page: Page, name: string) =>
  page.locator('.fx-notebar').getByRole('button', { name, exact: true })
const done = (page: Page) => tool(page, 'Done')
const start = (page: Page) => page.getByRole('button', { name: 'Tap here and type…' }).click()
const texts = (page: Page) =>
  lines(page).evaluateAll((all) => all.map((el) => (el as HTMLTextAreaElement).value))
/** Everything typed has reached the server, so a reload or another screen has it. */
const sent = async (page: Page) => {
  await page.waitForTimeout(600)
  await expect(page.locator('.fx-sync')).toHaveText('Synced')
}

test('writes lines, carries pinned notes and open tasks forward, and checks them off', async ({
  page,
}) => {
  await page.goto(`/notes?day=${DAY1}`)
  await start(page)
  // The line has the cursor at once, so the keyboard is up.
  await expect(cursor(page)).toBeFocused()
  await page.keyboard.type('Charge the pallet jack batteries')
  await tool(page, 'Task').click()
  await expect(tool(page, 'Task')).toHaveAttribute('aria-pressed', 'true')
  // Return starts the next one, and after a task it is another task.
  await page.keyboard.press('Enter')
  await expect(tool(page, 'Task')).toHaveAttribute('aria-pressed', 'true')
  // Return on an empty task takes its checkbox away.
  await page.keyboard.press('Enter')
  await expect(tool(page, 'Task')).toHaveAttribute('aria-pressed', 'false')
  await page.keyboard.type('Great job on the dock reset')
  await expect(tool(page, 'Recognition')).toHaveAttribute('aria-pressed', 'true')
  await tool(page, 'Pin').click()
  await page.keyboard.press('Enter')
  await page.keyboard.type('Walked the floor at 10')
  await done(page).click()

  expect(await texts(page)).toEqual([
    'Charge the pallet jack batteries',
    'Great job on the dock reset',
    'Walked the floor at 10',
  ])
  await expect(item(page, 'pallet jack').getByRole('checkbox')).toBeVisible()
  await expect(item(page, 'dock reset')).toContainText('Recognition')
  await expect(item(page, 'dock reset')).toContainText('Pinned')
  await sent(page)

  // The next day: the task and the pinned line come forward; the plain line does not.
  await page.getByRole('button', { name: 'Next day' }).click()
  await expect(page.getByRole('heading', { name: 'Still open' })).toBeVisible()
  await expect(item(page, 'pallet jack')).toContainText(/from Jun 10/)
  await expect(item(page, 'dock reset')).toBeVisible()
  await expect(item(page, 'Walked the floor')).toHaveCount(0)
  await page.waitForFunction(() =>
    document.getAnimations().every((a) => a.effect?.getTiming().iterations === Infinity),
  )
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])

  // Checked off, it stays struck through until you leave, and is gone from later days.
  await item(page, 'pallet jack').getByRole('checkbox').click()
  await expect(item(page, 'pallet jack').getByRole('checkbox')).toBeChecked()
  await sent(page)
  await page.goto('/notes?day=2031-06-11')
  await expect(item(page, 'dock reset')).toBeVisible()
  await expect(item(page, 'pallet jack')).toHaveCount(0)
  await page.goto(`/notes?day=${DAY1}`)
  await expect(item(page, 'pallet jack').getByRole('checkbox')).toBeChecked()
})

test('splits, joins, indents and reorders nothing on reload', async ({ page }) => {
  await page.goto('/notes?day=2030-01-05')
  await start(page)
  await page.keyboard.type('Stock the carts')
  await page.keyboard.press('Enter')
  await page.keyboard.type('Then the totes')
  await page.keyboard.press('Enter')
  await page.keyboard.type('Sweep')

  // Indented, with what is under it, and no deeper than one below the line above.
  await page.keyboard.press('Tab')
  await expect(item(page, 'Sweep')).toHaveAttribute('data-depth', '1')
  await item(page, 'Then the totes').getByRole('textbox').focus()
  await tool(page, 'Indent').click()
  await expect(item(page, 'Then the totes')).toHaveAttribute('data-depth', '1')
  await expect(item(page, 'Sweep')).toHaveAttribute('data-depth', '2')
  await tool(page, 'Indent').click()
  await expect(item(page, 'Then the totes')).toHaveAttribute('data-depth', '1')

  // Return in the middle splits the line, and the new one lands right under it.
  await item(page, 'Stock the carts').getByRole('textbox').focus()
  await cursor(page).evaluate((el) => (el as HTMLTextAreaElement).setSelectionRange(5, 5))
  await page.keyboard.press('Enter')
  expect(await texts(page)).toEqual(['Stock', 'the carts', 'Then the totes', 'Sweep'])
  await expect(cursor(page)).toHaveValue('the carts')
  // Backspace at the start puts them back together.
  await page.keyboard.press('Backspace')
  await expect(cursor(page)).toHaveValue('Stockthe carts')
  await page.keyboard.type(' ')
  expect(await texts(page)).toEqual(['Stock the carts', 'Then the totes', 'Sweep'])

  // "[] " at the start makes a checkbox; Backspace takes it away again.
  await cursor(page).evaluate((el) => (el as HTMLTextAreaElement).setSelectionRange(99, 99))
  await page.keyboard.press('Enter')
  await page.keyboard.type('[] count bins')
  await expect(cursor(page)).toHaveValue('count bins')
  await expect(tool(page, 'Task')).toHaveAttribute('aria-pressed', 'true')
  await done(page).click()
  await sent(page)
  await page.reload()
  await expect(lines(page)).toHaveCount(4)
  // Stored with a capital, in the order written, indented as left.
  expect(await texts(page)).toEqual(['Stock the carts', 'Count bins', 'Then the totes', 'Sweep'])
  await expect(item(page, 'Sweep')).toHaveAttribute('data-depth', '2')
  await expect(item(page, 'Count bins').getByRole('checkbox')).toBeVisible()
})

test('Return on a line with lines under it keeps them under it', async ({ page }) => {
  await page.goto('/notes?day=2030-01-12')
  await start(page)
  await page.keyboard.type('Parent')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Tab')
  await page.keyboard.type('Child')
  await item(page, 'Parent').getByRole('textbox').focus()
  await cursor(page).evaluate((el) => (el as HTMLTextAreaElement).setSelectionRange(99, 99))
  await page.keyboard.press('Enter')
  // Left empty, it goes, and the child has not moved.
  await done(page).click()
  expect(await texts(page)).toEqual(['Parent', 'Child'])
  await expect(item(page, 'Child')).toHaveAttribute('data-depth', '1')
})

test('deletes a line with undo, and keeps no empty ones', async ({ page }) => {
  await page.goto('/notes?day=2030-02-05')
  await start(page)
  await page.keyboard.type('   ')
  await done(page).click()
  await expect(lines(page)).toHaveCount(0)

  await start(page)
  await page.keyboard.type('First draft')
  await done(page).click()
  await item(page, 'First draft').getByRole('textbox').focus()
  await tool(page, 'Delete').click()
  await expect(lines(page)).toHaveCount(0)
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(item(page, 'First draft')).toBeVisible()

  // Rubbing out every word removes the line, and Undo brings the words back.
  await item(page, 'First draft').getByRole('textbox').fill('')
  await done(page).click()
  await expect(lines(page)).toHaveCount(0)
  await page.getByRole('button', { name: 'Undo' }).last().click()
  await expect(item(page, 'First draft')).toBeVisible()
})

test('with the keyboard up, the line being typed stays above the toolbar', async ({ page }) => {
  // iOS leaves the page its full height and shrinks only what can be seen: stand in for that.
  await page.addInitScript(() => {
    const view = new EventTarget()
    Object.defineProperty(view, 'height', { get: () => window.innerHeight - 336 })
    Object.defineProperty(view, 'offsetTop', { get: () => 0 })
    Object.defineProperty(window, 'visualViewport', { get: () => view })
  })
  await page.goto('/notes?day=2030-03-12')
  await start(page)
  for (let i = 1; i <= 8; i++) {
    await page.keyboard.type(`Line ${i} about the back room and the pallets waiting there`)
    await page.keyboard.press('Enter')
  }
  await page.keyboard.type('The last one')
  const dock = page.locator('.fx-notedock')
  await expect(dock).toHaveAttribute('data-keyboard', 'true')
  await expect(async () => {
    const line = await item(page, 'The last one').boundingBox()
    const bar = await dock.boundingBox()
    expect((line?.y ?? 0) + (line?.height ?? 0)).toBeLessThanOrEqual(bar?.y ?? 0)
  }).toPass()
  await done(page).click()
  await expect(dock).toHaveCount(0)
})

test('words typed just before leaving the screen are kept', async ({ page }) => {
  await page.goto('/notes?day=2030-03-05')
  await start(page)
  await page.keyboard.type('Half a thought')
  // Straight to another screen, with no Done and no pause.
  await page.locator('[data-line]:focus').blur()
  await page.getByRole('link', { name: /^Floor/ }).click()
  await page.getByRole('link', { name: /^Notes/ }).click()
  await expect(item(page, 'Half a thought')).toBeVisible()
})

test('your own keywords tag a line, and can be taken out again', async ({ page }) => {
  await page.goto('/settings')
  const words = page.getByRole('region', { name: 'Note keywords' })
  await words.getByLabel('New Recognition word').fill('Clutch')
  await words.getByRole('button', { name: 'Add Recognition word' }).click()
  await expect(words.getByRole('button', { name: 'Remove clutch from Recognition' })).toBeVisible()
  await page.waitForFunction(() =>
    document.getAnimations().every((a) => a.effect?.getTiming().iterations === Infinity),
  )
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])

  await page.goto('/notes?day=2030-04-05')
  await start(page)
  await page.keyboard.type('that was clutch')
  await expect(tool(page, 'Recognition')).toHaveAttribute('aria-pressed', 'true')
  await done(page).click()
  await sent(page)

  await page.goto('/settings')
  await words.getByRole('button', { name: 'Remove clutch from Recognition' }).click()
  await expect(words.getByRole('button', { name: /clutch/ })).toHaveCount(0)
  // What was already written keeps its tag.
  await page.goto('/notes?day=2030-04-05')
  await expect(item(page, 'clutch')).toContainText('Recognition')
})
