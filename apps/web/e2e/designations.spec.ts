import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'

const DAY = '2031-07-14'
test.beforeEach(({ browserName }, testInfo) => {
  test.skip(
    testInfo.project.name !== 'phone-light' || browserName !== 'chromium',
    'phone-light only',
  )
})

const row = (extra: Record<string, unknown>) => ({
  group: 'FULFILLMENT',
  badges: [],
  isTl: false,
  warnings: [],
  startMin: 420,
  endMin: 930,
  ...extra,
})
const grid = {
  gridDate: DAY,
  notes: [],
  rows: [
    row({ gridName: 'Alva, Sam', employeeId: '9501' }),
    row({ gridName: 'Bock, Ren', employeeId: '9502' }),
    row({ gridName: 'Cole, Tia', employeeId: '9503' }),
    row({ gridName: 'Dunn, Uma', employeeId: '9504' }),
    row({ gridName: 'Eng, Wes', employeeId: '9505' }),
    row({ gridName: 'Fox, Zoe', employeeId: '9506' }),
    row({ gridName: 'Lead, Boss', employeeId: '9507', badges: ['TL'], isTl: true }),
  ],
}

async function addTheTeam(page: Page) {
  await page.route('**/api/import/status', (route) => route.fulfill({ json: { available: true } }))
  await page.route('**/api/import/grid', (route) =>
    route.fulfill({ json: { ...grid, model: 'test' } }),
  )
  await page.goto(`/team?day=${DAY}`)
  await page.getByRole('button', { name: 'Import the grid' }).click()
  await page.getByRole('button', { name: 'Use photos instead' }).click()
  const jpeg = await page.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = 20
    c.height = 20
    c.getContext('2d')?.fillRect(0, 0, 10, 10)
    return c.toDataURL('image/jpeg').split(',')[1] as string
  })
  await page
    .getByLabel('Photos of the daily grid')
    .setInputFiles({ name: 'g.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(jpeg, 'base64') })
  await page.getByRole('button', { name: 'Read the grid' }).click()
  await page.getByRole('button', { name: /^Add 7 to / }).click()
  await expect(page.getByRole('button').filter({ hasText: 'Zoe' })).toBeVisible()
}
// Rows begin with the name, and another row can mention it ('with Sam'), so match the start.
const person = (page: Page, name: string) =>
  page.getByRole('button').filter({ hasText: new RegExp(`^${name}`) })
/** A phone lists the day by person: each name with its break and meal as buttons. */
const entryButton = (page: Page, who: string, kind: 'Break' | 'Meal') =>
  page
    .locator('.fx-schedule__person')
    .filter({ hasText: new RegExp(`^${who}\\b`) })
    .getByRole('button', { name: new RegExp(`^${kind} \\d`) })
const startOf = async (page: Page, who: string, kind: 'Break' | 'Meal') =>
  /\d+:\d\d[ap]/.exec((await entryButton(page, who, kind).textContent()) ?? '')?.[0]

test('links a pair, marks the SFS team and Workday training, and the schedule follows', async ({
  page,
}) => {
  await addTheTeam(page)

  // Link Sam and Ren from Sam's side. Ren's row then shows the link too.
  await person(page, 'Sam').click()
  await page.getByRole('dialog').getByRole('button', { name: 'Edit partner and badges' }).click()
  await page.getByRole('button', { name: /Takes breaks and meals with/ }).click()
  await page.getByRole('option', { name: 'Ren' }).click()
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(person(page, 'Sam')).toContainText('with Ren')
  await expect(person(page, 'Ren')).toContainText('with Sam')

  // Wes is in Workday training today.
  await person(page, 'Wes').click()
  await page
    .getByRole('dialog')
    .getByRole('switch', { name: 'In Workday training' })
    .locator('..')
    .click()
  await expect(person(page, 'Wes')).toContainText('Training')
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click()

  // The SFS team is picked from one list, and sticks to the person.
  await page.getByRole('button', { name: 'More for the team' }).click()
  await page.getByRole('menuitem', { name: 'SFS team' }).click()
  await page.getByRole('checkbox', { name: 'Tia' }).click()
  await page.getByRole('checkbox', { name: 'Uma' }).click()
  await expect(page.getByRole('checkbox', { name: 'Boss' })).toHaveCount(0)
  await page.waitForFunction(() =>
    document.getAnimations().every((a) => a.effect?.getTiming().iterations === Infinity),
  )
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
  await page.getByRole('button', { name: /^Save/ }).click()
  await expect(person(page, 'Tia')).toContainText('SFS')
  await expect(person(page, 'Uma')).toContainText('SFS')
  await expect(person(page, 'Sam')).not.toContainText('SFS')

  // Build the schedule: the pair goes together, and the two on SFS do not go together.
  await page.getByRole('link', { name: 'Schedule' }).click()
  await page.getByRole('button', { name: 'Build schedule' }).click()
  await expect(page.getByText('Schedule built.')).toBeVisible()
  expect(await startOf(page, 'Sam', 'Break')).toBe(await startOf(page, 'Ren', 'Break'))
  expect(await startOf(page, 'Sam', 'Meal')).toBe(await startOf(page, 'Ren', 'Meal'))
  expect(await startOf(page, 'Tia', 'Break')).not.toBe(await startOf(page, 'Uma', 'Break'))
  expect(await startOf(page, 'Tia', 'Meal')).not.toBe(await startOf(page, 'Uma', 'Meal'))
  // The reason is in the break's own sheet.
  await entryButton(page, 'Sam', 'Break').click()
  await expect(page.getByRole('dialog').getByText(/Together with/)).toBeVisible()
  await page.getByRole('button', { name: 'Close' }).click()
  // Every meal is on the hour or the half hour here: there is room, so nothing needs staggering.
  const meals = await page
    .locator('.fx-schedule__person')
    .getByRole('button', { name: /^Meal \d/ })
    .allTextContents()
  expect(meals.length).toBeGreaterThan(0)
  for (const m of meals) expect(/^Meal \d+:(00|30)[ap]/.test(m), m).toBe(true)

  // The Plan names them for the sheet's own boxes.
  await page.getByRole('radio', { name: 'Plan' }).click()
  await expect(page.getByText('SFS team: Tia, Uma')).toBeVisible()
  await expect(page.getByText('Workday training: Wes')).toBeVisible()
})

test('unlinking from one side frees both, and SFS is chosen day by day', async ({ page }) => {
  // Its own days, so it does not meet the first test's people.
  let day = '2031-07-15'
  await page.route('**/api/import/status', (route) => route.fulfill({ json: { available: true } }))
  await page.route('**/api/import/grid', (route) =>
    route.fulfill({ json: { ...grid, gridDate: day, model: 'test' } }),
  )
  const jpeg = await page.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = 20
    c.height = 20
    c.getContext('2d')?.fillRect(0, 0, 10, 10)
    return c.toDataURL('image/jpeg').split(',')[1] as string
  })
  const importDay = async (date: string) => {
    day = date
    await page.goto(`/team?day=${date}`)
    await page.getByRole('button', { name: 'Import the grid' }).click()
    await page.getByRole('button', { name: 'Use photos instead' }).click()
    await page
      .getByLabel('Photos of the daily grid')
      .setInputFiles({ name: 'g.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(jpeg, 'base64') })
    await page.getByRole('button', { name: 'Read the grid' }).click()
    await page.getByRole('button', { name: /^Add 7 to / }).click()
    await expect(person(page, 'Zoe')).toBeVisible()
  }
  await importDay('2031-07-15')

  await person(page, 'Sam').click()
  await page.getByRole('dialog').getByRole('button', { name: 'Edit partner and badges' }).click()
  await page.getByRole('button', { name: /Takes breaks and meals with/ }).click()
  await page.getByRole('option', { name: 'Ren' }).click()
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(person(page, 'Ren')).toContainText('with Sam')

  await person(page, 'Ren').click()
  await page.getByRole('dialog').getByRole('button', { name: 'Edit partner and badges' }).click()
  await page.getByRole('button', { name: 'Clear link' }).click()
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(person(page, 'Ren')).not.toContainText('with')
  await expect(person(page, 'Sam')).not.toContainText('with')

  // Zoe is on SFS today, and that survives a reload.
  await page.getByRole('button', { name: 'More for the team' }).click()
  await page.getByRole('menuitem', { name: 'SFS team' }).click()
  await page.getByRole('checkbox', { name: 'Zoe' }).click()
  await page.getByRole('button', { name: /^Save/ }).click()
  await expect(person(page, 'Zoe')).toContainText('SFS')
  await page.goto('/team?day=2031-07-15')
  await expect(person(page, 'Zoe')).toContainText('SFS')

  // The next day starts with nobody on SFS, though it is the same Zoe.
  await importDay('2031-07-16')
  await expect(person(page, 'Zoe')).not.toContainText('SFS')
  await page.getByRole('button', { name: 'More for the team' }).click()
  await page.getByRole('menuitem', { name: 'SFS team' }).click()
  await expect(page.getByRole('checkbox', { name: 'Zoe' })).toHaveAttribute('aria-checked', 'false')
  await page.getByRole('button', { name: 'Close' }).click()

  // And the first day still has her.
  await page.goto('/team?day=2031-07-15')
  await expect(person(page, 'Zoe')).toContainText('SFS')
})
