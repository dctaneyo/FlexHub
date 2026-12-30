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
    // A reconnect tried while a test has the device offline on purpose is the app working.
    if (message.type() === 'error' && !/ERR_INTERNET_DISCONNECTED/.test(message.text()))
      problems.push(`console: ${message.text()}`)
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

/** A 4-digit ID for a made-up person, the same every time for the same name. */
const idFor = (name: string) =>
  String(1000 + [...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 8999, 7))

async function addMember(page: Page, name: string, goesBy?: string) {
  await page.getByRole('button', { name: 'Add TM' }).click()
  await page.getByLabel('Name', { exact: true }).fill(name)
  await page.getByLabel('Employee ID', { exact: true }).fill(idFor(name))
  await page.getByRole('button', { name: 'Starts' }).click()
  await page.getByRole('button', { name: 'Set time' }).click()
  await page.getByRole('button', { name: 'Add to day' }).click()
  if (goesBy) {
    // A nickname is about the person, so it is set from Edit person once they are on the day.
    await page
      .getByRole('button')
      .filter({ hasText: new RegExp(`^${name.split(', ')[1]}`) })
      .click()
    await page.getByRole('dialog').getByRole('button', { name: /^More/ }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Edit person' }).click()
    await page.getByLabel('Goes by (optional)').fill(goesBy)
    await page.getByRole('button', { name: 'Save', exact: true }).click()
  }
}
/** Scans measure contrast on the resting state, so wait for entry animations to end. */
async function scan(page: Page) {
  await page.waitForFunction(() =>
    document.getAnimations().every((a) => a.effect?.getTiming().iterations === Infinity),
  )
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
  await expect(row(page, 'Jay')).toContainText('6a–2:30p')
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
  await page.getByRole('button', { name: 'Add TM' }).click()
  await page.getByRole('button', { name: 'Add to day' }).click()
  await expect(page.getByText('Enter a name.')).toBeVisible()
  await expect(page.getByText('Enter their 4-digit ID.')).toBeVisible()
  await expect(page.getByText('Choose a start time.')).toBeVisible()
  expect(await scan(page)).toEqual([])
})
test('a person is edited apart from their shift, and the ID is checked', async ({ page }) => {
  await page.goto('/team')
  await addMember(page, 'Cruz, Dee')
  await row(page, 'Dee').click()
  const panel = page.getByRole('dialog', { name: 'Dee' })
  const small = await panel
    .getByRole('button')
    .evaluateAll((els) =>
      els
        .map((el) => ({ t: el.textContent?.trim(), h: el.getBoundingClientRect().height }))
        .filter((b) => b.h > 0 && b.h < 47.5),
    )
  expect(small).toEqual([])
  await panel.getByRole('button', { name: /^More/ }).click()
  await panel.getByRole('button', { name: 'Edit person' }).click()
  const sheet = page.getByRole('dialog', { name: 'Edit Dee' })
  await sheet.getByLabel('Employee ID (optional)').fill('12')
  await sheet.getByRole('button', { name: 'Save' }).click()
  await expect(sheet.getByText('The ID is 4 digits.')).toBeVisible()
  await sheet.getByLabel('Goes by (optional)').fill('Dede')
  await sheet.getByLabel('Employee ID (optional)').fill('')
  await sheet.getByRole('button', { name: 'Save' }).click()
  await expect(row(page, 'Dede')).toBeVisible()
  // Undo puts the name back.
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(row(page, /^Dee/)).toBeVisible()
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
  // A switch does its job when it is flipped: there is no Save.
  await other.page
    .getByRole('dialog')
    .getByRole('switch', { name: 'Called out' })
    .locator('..')
    .click()
  await expect(row(page, 'Kimmy')).toContainText('Called out')
  await other.page.getByRole('dialog').getByRole('button', { name: 'Close' }).click()

  await row(page, 'Kimmy').click()
  await page.getByRole('dialog').getByRole('button', { name: /^More/ }).click()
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

test('the same ID cannot be added twice: typing it brings up who it is, and says they are already here', async ({
  page,
}) => {
  await page.goto('/team')
  await addMember(page, 'Lopez, Ana')
  await page.getByRole('button', { name: 'Add TM' }).click()
  await page.getByLabel('Employee ID', { exact: true }).fill(idFor('Lopez, Ana'))
  // The ID is who they are: the name comes with it.
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue('Lopez, Ana')
  await page.getByRole('button', { name: 'Starts' }).click()
  await page.getByRole('button', { name: 'Set time' }).click()
  await page.getByRole('button', { name: 'Add to day' }).click()
  await expect(page.getByText('Lopez, Ana is already on this day.')).toBeVisible()
})

test('one person on two profiles is merged by giving them the same ID', async ({ page }) => {
  await page.goto('/team')
  // Two profiles with one name, as happens when someone is added by hand and then imported.
  const add = async (id: string) => {
    await page.getByRole('button', { name: 'Add TM' }).click()
    await page.getByLabel('Name', { exact: true }).fill('Kah, Georgine')
    await page.getByLabel('Employee ID', { exact: true }).fill(id)
    await page.getByRole('button', { name: 'Starts' }).click()
    await page.getByRole('button', { name: 'Set time' }).click()
    await page.getByRole('button', { name: 'Add to day' }).click()
  }
  await add('3006')
  await add('6376')
  // Told apart by their IDs, never by a code of ours.
  await expect(row(page, /Georgine Kah #3006/)).toBeVisible()
  await expect(row(page, /Georgine Kah #6376/)).toBeVisible()
  await row(page, /#6376/).click()
  await page.getByRole('dialog').getByRole('button', { name: /^More/ }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Edit person' }).click()
  const sheet = page.getByRole('dialog', { name: /^Edit/ })
  await sheet.getByLabel('Employee ID (optional)').fill('3006')
  await sheet.getByRole('button', { name: 'Merge with Kah, Georgine' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Merge' }).click()
  await expect(page.getByText(/is merged into Kah, Georgine/)).toBeVisible()
  // One person now, on the day twice, with no mark to tell her from herself.
  await expect(row(page, /^Georgine/)).toHaveCount(2)
  await expect(row(page, /#\d+/)).toHaveCount(0)
})
