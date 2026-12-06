import AxeBuilder from '@axe-core/playwright'
import { type Browser, expect, type Page, test } from '@playwright/test'
import { STATE_FILE } from './global-setup'

// One shared account and day, so these run in order and each test uses names of its own.
// Only the light phone project runs them: the screen is the same in the others.
test.describe.configure({ mode: 'serial' })

let problems: string[] = []
const watch = (page: Page) => {
  page.on('pageerror', (error) => problems.push(`pageerror: ${error.message}`))
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(`console: ${message.text()}`)
  })
}
test.beforeEach(({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'phone-light', 'phone-light only')
  problems = []
  watch(page)
})
test.afterEach(() => {
  expect(problems).toEqual([])
})

async function secondDevice(browser: Browser) {
  const context = await browser.newContext({
    storageState: STATE_FILE,
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  })
  const page = await context.newPage()
  watch(page)
  await page.goto('/team')
  return { context, page }
}

async function addMember(page: Page, name: string, goesBy?: string) {
  await page.getByRole('button', { name: 'Add team member' }).click()
  await page.getByLabel('Name', { exact: true }).fill(name)
  if (goesBy) await page.getByLabel('Goes by (optional)').fill(goesBy)
  await page.getByRole('button', { name: 'Starts' }).click()
  await page.getByRole('button', { name: 'Set time' }).click()
  await page.getByRole('button', { name: 'Add to day' }).click()
}
/** Scans measure contrast on the resting state, so wait for entry animations to end. */
async function scan(page: Page) {
  await page.waitForFunction(() => document.getAnimations().length === 0)
  return (await new AxeBuilder({ page }).analyze()).violations
}
const row = (page: Page, text: string | RegExp) =>
  page.getByRole('button').filter({ hasText: text })

test('adds team members, keeps them after a reload, and tells apart two with the same first name', async ({
  page,
}) => {
  await page.goto('/team')
  await expect(page.getByRole('heading', { name: 'No team added yet' })).toBeVisible()
  await addMember(page, 'Doe, Jay')
  await expect(row(page, 'Jay')).toContainText('6:00a to 2:30p')
  await expect(row(page, 'Jay')).not.toContainText('Jay D.')

  await addMember(page, 'Nakamura, Jay')
  await expect(row(page, 'Jay D.')).toBeVisible()
  await expect(row(page, 'Jay N.')).toBeVisible()

  expect(await scan(page)).toEqual([])

  await page.reload()
  await expect(row(page, 'Jay D.')).toBeVisible()
  await expect(row(page, 'Jay N.')).toBeVisible()
})

test('checks the form before saving', async ({ page }) => {
  await page.goto('/team')
  await page.getByRole('button', { name: 'Add team member' }).click()
  await page.getByLabel('Employee ID (optional)').fill('12')
  await page.getByRole('button', { name: 'Add to day' }).click()
  await expect(page.getByText('Enter a name.')).toBeVisible()
  await expect(page.getByText('The ID is 4 digits.')).toBeVisible()
  await expect(page.getByText('Choose a start time.')).toBeVisible()
  expect(await scan(page)).toEqual([])
})

test('a change on one device appears on another straight away, including edits and undo', async ({
  page,
  browser,
}) => {
  await page.goto('/team')
  const other = await secondDevice(browser)
  await addMember(page, 'Lee, Kim', 'Kimmy')
  await expect(row(other.page, 'Kimmy')).toBeVisible()

  await row(other.page, 'Kimmy').click()
  await other.page.getByRole('switch', { name: 'Called out' }).click()
  await other.page.getByRole('button', { name: 'Save' }).click()
  await expect(row(page, 'Kimmy')).toContainText('Called out')

  await row(page, 'Kimmy').click()
  await page.getByRole('button', { name: 'Remove from day' }).click()
  await expect(row(other.page, 'Kimmy')).toHaveCount(0)
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(row(other.page, 'Kimmy')).toBeVisible()
  await other.context.close()
})

test('works offline, says what is waiting, and sends it when the connection returns', async ({
  page,
  context,
  browser,
}) => {
  await page.goto('/team')
  await expect(page.locator('.fx-sync').filter({ hasText: 'Synced' })).toBeVisible()
  const other = await secondDevice(browser)
  await expect(other.page.locator('.fx-sync').filter({ hasText: 'Synced' })).toBeVisible()

  await context.setOffline(true)
  await expect(page.locator('.fx-sync')).toContainText('Offline')
  await addMember(page, 'Ortiz, Pat')
  await expect(row(page, 'Pat')).toBeVisible()
  // A person and their shift are two writes.
  await expect(page.locator('.fx-sync')).toContainText('2 changes waiting')
  await expect(row(other.page, 'Pat')).toHaveCount(0)

  await context.setOffline(false)
  await expect(page.locator('.fx-sync')).toContainText('Synced')
  await expect(row(other.page, 'Pat')).toBeVisible()
  await other.context.close()
})
