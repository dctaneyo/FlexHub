import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'

test.beforeEach(({ browserName }, testInfo) => {
  test.skip(
    !['phone-light', 'desktop-light'].includes(testInfo.project.name) || browserName !== 'chromium',
    'a phone and a computer are enough',
  )
})

// Made-up people, two of them with the same first name.
const GRID = `Fulfillment3
Fulfillment
Fulfillment
Qa, Sam (8701)6a-230p (8.00)
Qbee, Alex (8702)6a-230p (8.00)
Qcee, Alex (8703)7a-330p (8.00)`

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
    .getByRole('button', { name: /^Add 3 to/ })
    .click()
  await expect(page.getByText(/^Added 3 to/)).toBeVisible()
}

test('a note is typed and goes: who, what kind and task are read from the words', async ({
  page,
}, testInfo) => {
  const phone = testInfo.project.name === 'phone-light'
  // Every test shares the account, so each screen has its own day.
  const day = phone ? '2031-11-18' : '2031-11-19'
  const word = phone ? 'phone' : 'desk'
  await importIt(page, day)
  await page.getByRole('link', { name: /^Notes/ }).click()
  const line = page.getByRole('textbox', { name: 'Note' })
  const about = page.getByRole('group', { name: 'About' })
  const type = page.getByRole('group', { name: 'Type' })
  const listed = (text: string) =>
    page.getByRole('main').getByRole('listitem').filter({ hasText: text })
  if (phone) await page.getByRole('button', { name: 'Write a note' }).click()
  await expect(line).toBeFocused()

  // Who and what kind light up as it is typed; one tap marks it a task; Return saves.
  await line.pressSequentially(`retrain sam on rts ${word}`)
  await expect(about.getByRole('button', { name: 'About Sam. Remove' })).toBeVisible()
  await expect(type.getByRole('button', { name: 'Training' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await type.getByRole('button', { name: 'Task' }).click()
  await expect(line).toBeFocused()
  await line.press('Enter')
  const first = listed(`Retrain sam on rts ${word}`)
  await expect(first).toContainText('Training')
  await expect(first).toContainText('Task')
  await expect(first).toContainText('Sam')

  // The line is ready for the next one. Two called Alex: it asks.
  await expect(line).toBeFocused()
  await expect(line).toHaveValue('')
  await line.pressSequentially(`great job alex ${word}`)
  await expect(about).toContainText('Which one?')
  await about.getByRole('button', { name: 'Alex Qc' }).click()
  await line.press('Enter')
  await expect(listed(`Great job alex ${word}`)).toContainText('Alex Qc')
  await expect(listed(`Great job alex ${word}`)).toContainText('Recognition')

  // A guess can be taken back, "@" finds a name, and Undo removes what was just saved.
  await line.pressSequentially(`late cart ${word} @sa`)
  await about.getByRole('button', { name: 'Sam', exact: true }).click()
  await expect(line).toHaveValue(`late cart ${word} Sam `)
  await type.getByRole('button', { name: 'Coaching' }).click()
  await expect(type.getByRole('button', { name: 'Coaching' })).toHaveAttribute(
    'aria-pressed',
    'false',
  )
  await line.press('Enter')
  const third = listed(`Late cart ${word}`)
  await expect(third).not.toContainText('Coaching')
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(third).toHaveCount(0)

  // A half-written note is still there after looking at another screen.
  await line.pressSequentially(`half a thought ${word}`)
  await page.waitForFunction(() => document.getAnimations().length === 0)
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
  if (phone) await page.getByRole('button', { name: 'Done', exact: true }).click()
  await page.getByRole('link', { name: /^Floor/ }).click()
  if (phone) {
    await page.getByRole('link', { name: /^Notes/ }).click()
    await page.getByRole('button', { name: `half a thought ${word}` }).click()
  } else {
    // On a computer, N brings you back to the line from any screen.
    await page.locator('.fx-shell__main').click({ position: { x: 5, y: 5 } })
    await page.keyboard.press('n')
    await expect(page).toHaveURL(/\/notes/)
  }
  await expect(line).toBeFocused()
  await expect(line).toHaveValue(`half a thought ${word}`)
})
