import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'

test.beforeEach(({ browserName }, testInfo) => {
  test.skip(
    testInfo.project.name !== 'phone-light' || browserName !== 'chromium',
    'phone-light only',
  )
})
const pick = async (page: Page, label: string, option: string) => {
  await page.getByRole('button', { name: new RegExp(`^${label}`) }).click()
  await page
    .getByRole('dialog', { name: label })
    .getByRole('option', { name: option, exact: true })
    .click()
}
/** A 4-digit ID for a made-up person, the same every time for the same name. */
const idFor = (name: string) =>
  String(1000 + [...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 8999, 7))
const addMember = async (page: Page, name: string, center?: string) => {
  await page.getByRole('button', { name: 'Add TM' }).click()
  await page.getByLabel('Name', { exact: true }).fill(name)
  await page.getByLabel('Employee ID', { exact: true }).fill(idFor(name))
  if (center) await pick(page, 'Works in today', center)
  await page.getByRole('button', { name: 'Starts' }).click()
  await page.getByRole('button', { name: 'Set time' }).click()
  await page.getByRole('button', { name: 'Add to day' }).click()
}
const person = (page: Page, text: string | RegExp) =>
  page.getByRole('button').filter({ hasText: text })

test('someone from another work center is not scheduled, and is remembered for the next day', async ({
  page,
}) => {
  await page.clock.install({ time: new Date(2031, 8, 15, 7, 0) })
  await page.goto('/team?day=2031-09-15')
  await addMember(page, 'Alva, Ren')
  await addMember(page, 'Kimura, Pua', 'Market')
  // Team opens on Fulfillment once there is more than one center on the day.
  await page
    .getByRole('group', { name: 'Work center' })
    .getByRole('button', { name: /^All/ })
    .click()
  await expect(person(page, /^Pua/)).toBeVisible()
  // Fulfillment gets a schedule; Market is named and left out.
  await page.getByRole('link', { name: /^Schedule/ }).click()
  await page.getByRole('button', { name: 'Build schedule' }).click()
  await expect(page.getByText('Schedule built.')).toBeVisible()
  await page.getByRole('radio', { name: 'By person' }).click()
  // Someone from another center is not on the schedule at all.
  await expect(page.getByText('Pua')).toHaveCount(0)
  await expect(page.getByRole('button', { name: /^Break \d+:\d\d[ap]/ })).toHaveCount(1)
  // Next day: Pua is picked from the people seen before, and comes back as Market.
  await page.goto('/team?day=2031-09-16')
  await page.getByRole('button', { name: 'Add TM' }).click()
  await page.getByRole('button', { name: /^Someone from an earlier day/ }).click()
  await page.getByRole('searchbox', { name: 'Search Someone from an earlier day' }).fill('Kimura')
  await page.getByRole('option', { name: 'Kimura, Pua' }).click()
  await expect(page.getByRole('button', { name: /^Works in today/ })).toContainText('Market')
  // A pickup: Fulfillment for the day, and the usual center stays Market.
  await pick(page, 'Works in today', 'Fulfillment')
  await page.getByRole('button', { name: 'Starts' }).click()
  await page.getByRole('button', { name: 'Set time' }).click()
  await page.getByRole('button', { name: 'Add to day' }).click()
  await page.getByRole('link', { name: /^Schedule/ }).click()
  await page.getByRole('button', { name: 'Build schedule' }).click()
  await expect(page.getByText('Schedule built.')).toBeVisible()
  await page.getByRole('radio', { name: 'By person' }).click()
  await expect(page.getByRole('button', { name: /^Break \d+:\d\d[ap]/ })).toHaveCount(1)
  await expect(page.getByText('Works in Market')).toHaveCount(0)
  // And on a third day they are Market again, because that is where they usually work.
  await page.goto('/team?day=2031-09-17')
  await page.getByRole('button', { name: 'Add TM' }).click()
  await page.getByRole('button', { name: /^Someone from an earlier day/ }).click()
  await page.getByRole('searchbox', { name: 'Search Someone from an earlier day' }).fill('Kimura')
  await page.getByRole('option', { name: 'Kimura, Pua' }).click()
  await expect(page.getByRole('button', { name: /^Works in today/ })).toContainText('Market')
})

test('the Floor add sheet has a work center that starts on the last one used', async ({ page }) => {
  await page.clock.install({ time: new Date(2031, 8, 18, 7, 0) })
  await page.goto('/team?day=2031-09-18')
  await addMember(page, 'Alva, Ren')
  await page.getByRole('link', { name: /^Floor/ }).click()
  await page.getByRole('button', { name: 'Floor options' }).click()
  await page.getByRole('menuitem', { name: 'Add TM' }).click()
  const sheet = page.getByRole('dialog', { name: 'Add team member' })
  await expect(sheet.getByRole('button', { name: /^Work center/ })).toContainText('Fulfillment')
  await sheet.getByLabel('Name').fill('Ito, Mel')
  await sheet.getByLabel('Employee ID').fill('7777')
  await pick(page, 'Work center', 'Market')
  await sheet.getByRole('button', { name: 'Add Ito, Mel' }).click()
  await expect(page.getByText('Added Ito, Mel to the day')).toBeVisible()
  // Mel is in a group of their own under the tiles, saying where they are from, and Ren is not.
  const helping = page.getByRole('region', { name: 'Helping from other work centers' })
  const tile = helping
    .locator('.fx-tile')
    .filter({ has: page.locator('.fx-tile__name', { hasText: /^Mel$/ }) })
  await expect(tile).toBeVisible()
  await expect(tile).toContainText('Market')
  await expect(helping.locator('.fx-tile')).toHaveCount(1)
  await expect(tile.locator('.fx-strip__mark')).toHaveCount(0)
  // The counts are of Fulfillment's own team.
  await expect(page.locator('.fx-stat').filter({ hasText: 'On the floor' })).toContainText('1')
  // Team can show one center at a time, and says which each is in.
  await page.getByRole('link', { name: /^Team/ }).click()
  const chips = page.getByRole('group', { name: 'Work center' })
  await expect(chips.getByRole('button', { name: /^All/ })).toContainText('2')
  await chips.getByRole('button', { name: /^Market/ }).click()
  await expect(person(page, /^Mel/)).toContainText('Market')
  await expect(person(page, /^Ren/)).toHaveCount(0)
  await chips.getByRole('button', { name: /^Market/ }).click()
  await expect(person(page, /^Ren/)).toBeVisible()
  await page.getByRole('link', { name: /^Floor/ }).click()
  // The next new person starts on Market.
  await page.getByRole('button', { name: 'Floor options' }).click()
  await page.getByRole('menuitem', { name: 'Add TM' }).click()
  await expect(
    page.getByRole('dialog', { name: 'Add team member' }).getByRole('button', {
      name: /^Work center/,
    }),
  ).toContainText('Market')
})

test('the list of work centers can be added to and taken from, and Fulfillment stays', async ({
  page,
}) => {
  await page.goto('/settings')
  const list = page.getByRole('region', { name: 'Work centers' })
  await expect(list.getByRole('button', { name: 'Remove Fulfillment' })).toHaveCount(0)
  await expect(list).toContainText('Market')
  await list.getByLabel('New work center').fill('Pharmacy')
  await list.getByRole('button', { name: 'Add work center' }).click()
  await expect(list).toContainText('Pharmacy')
  // The same name again is refused, and says so.
  await list.getByLabel('New work center').fill('pharmacy')
  await list.getByRole('button', { name: 'Add work center' }).click()
  await expect(list).toContainText('That one is already on the list.')
  await list.getByLabel('New work center').fill('')
  await list.getByRole('button', { name: 'Remove Pharmacy', exact: true }).click()
  await expect(list).not.toContainText('Pharmacy')
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(list).toContainText('Pharmacy')
  await page.waitForFunction(() =>
    document.getAnimations().every((a) => a.effect?.getTiming().iterations === Infinity),
  )
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
})
