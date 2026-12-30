import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'

test.beforeEach(({ browserName }, testInfo) => {
  test.skip(
    !['phone-light', 'desktop-light'].includes(testInfo.project.name) || browserName !== 'chromium',
    'a phone and a computer are enough',
  )
})

// Made-up people, two of them with the same first name.
const GRID = `Fulfillment4
Fulfillment
Fulfillment
Qa, Sam (8701)6a-230p (8.00)
Qbee, Alex (8702)6a-230p (8.00)
Qcee, Alex (8703)7a-330p (8.00)
Qdee, Moe (8704)7a-330p (8.00)`

const importIt = async (page: Page, day: string) => {
  await page.clock.install({
    time: new Date(
      Number(day.slice(0, 4)),
      Number(day.slice(5, 7)) - 1,
      Number(day.slice(8)),
      9,
      0,
    ),
  })
  await page.goto(`/team?day=${day}`)
  await page.getByRole('button', { name: 'Import the grid' }).click()
  const sheet = page.getByRole('dialog', { name: 'Import the daily grid' })
  await sheet.getByLabel('Daily grid').fill(GRID)
  await sheet.getByRole('button', { name: 'Read the grid' }).click()
  await page
    .getByRole('dialog', { name: 'Check the team' })
    .getByRole('button', { name: /^Add 4 to/ })
    .click()
  await expect(page.getByText(/^Added 4 to/)).toBeVisible()
}

test('who, what kind and task are read from each line as it is typed', async ({
  page,
}, testInfo) => {
  const phone = testInfo.project.name === 'phone-light'
  // Every test shares the account, so each screen has its own day.
  const day = phone ? '2031-11-18' : '2031-11-19'
  const word = phone ? 'phone' : 'desk'
  await importIt(page, day)
  await page.getByRole('link', { name: /^Notes/ }).click()
  const cursor = page.locator('[data-line]:focus')
  const item = (text: string) => page.getByRole('listitem').filter({ hasText: text })
  const tags = page.getByRole('group', { name: 'Tags' })
  // A computer has the cursor ready; a phone takes one tap.
  if (phone) await page.getByRole('button', { name: 'Tap here and type…' }).click()
  await expect(cursor).toBeFocused()

  // A line about several people recognizes every one of them.
  await page.keyboard.type(`great job sam and moe for helping ${word}`)
  const many = item(`helping ${word}`)
  const people = page.getByRole('group', { name: 'People' })
  await expect(people.getByRole('button', { name: 'Remove Sam' })).toBeVisible()
  await expect(people.getByRole('button', { name: 'Remove Moe' })).toBeVisible()
  await expect(many).toContainText('Recognition')
  // The labels under a line are only labels: tapping them takes nothing off.
  await many.getByText('Recognition').click()
  await many.getByText('Sam', { exact: true }).last().click()
  await expect(many).toContainText('Recognition')
  await expect(many.getByText('Sam', { exact: true }).last()).toBeVisible()
  // With the cursor in the line, the toolbar takes a name off and puts it back.
  await people.getByRole('button', { name: 'Remove Moe' }).click()
  await expect(cursor).toBeFocused()
  await expect(many.getByText('Moe', { exact: true })).toHaveCount(0)
  await people.getByRole('button', { name: 'Tag Moe' }).click()
  await expect(people.getByRole('button', { name: 'Remove Moe' })).toBeVisible()

  // Two called Alex: it asks, and both can be taken.
  await page.keyboard.press('Enter')
  await page.keyboard.type(`alex was late ${word}`)
  const two = item(`was late ${word}`)
  await two.getByRole('button', { name: 'Tag Alex Qc' }).click()
  await expect(cursor).toBeFocused()
  await expect(people.getByRole('button', { name: 'Remove Alex Qc' })).toBeVisible()
  await expect(two.getByRole('button', { name: /^Tag / })).toHaveCount(0)

  // A tag taken off stays off while the line is typed, and "@" finds a name.
  await tags.getByRole('button', { name: 'Coaching' }).click()
  await page.keyboard.type(' with @sa')
  await tags.getByRole('button', { name: '@Sam', exact: true }).click()
  await expect(cursor).toHaveValue(`alex was late ${word} with Sam `)
  await expect(people.getByRole('button', { name: 'Remove Sam' })).toBeVisible()
  await expect(tags.getByRole('button', { name: 'Coaching' })).toHaveAttribute(
    'aria-pressed',
    'false',
  )
  await expect(two).not.toContainText('Coaching')

  await page.waitForFunction(() =>
    document.getAnimations().every((a) => a.effect?.getTiming().iterations === Infinity),
  )
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])

  if (!phone) {
    // Escape puts the line down, and N brings you back to a new one from any screen.
    await page.keyboard.press('Escape')
    await page.getByRole('link', { name: /^Floor/ }).click()
    await page.locator('.fx-shell__main').click({ position: { x: 5, y: 5 } })
    await page.keyboard.press('n')
    await expect(page).toHaveURL(/\/notes/)
    await expect(cursor).toBeFocused()
    await expect(cursor).toHaveValue('')
  }
})
