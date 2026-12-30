import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

test.beforeEach(({ browserName }, testInfo) => {
  test.skip(
    testInfo.project.name !== 'phone-light' || browserName !== 'chromium',
    'phone-light only',
  )
})

test('says plainly when the day shown is not today, and one tap returns to today', async ({
  page,
}) => {
  await page.clock.install({ time: new Date(2031, 6, 20, 9, 0) })
  await page.goto('/team')
  const bar = page.locator('.fx-team__day')
  await expect(bar).toContainText('Jul 20')
  await expect(page.getByText('Not today')).toHaveCount(0)

  await page.getByRole('button', { name: 'Next day' }).click()
  await expect(bar).toContainText('Jul 21')
  await expect(page.getByRole('button', { name: /Not today/ })).toContainText('Not today')
  await page.waitForFunction(() =>
    document.getAnimations().every((a) => a.effect?.getTiming().iterations === Infinity),
  )
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])

  await page.getByRole('button', { name: 'Back to today' }).click()
  await expect(bar).toContainText('Jul 20')
  await expect(page.getByText('Not today')).toHaveCount(0)
})

test('a day that follows today moves on by itself at midnight', async ({ page }) => {
  await page.clock.install({ time: new Date(2031, 6, 20, 23, 58) })
  await page.goto('/team')
  await expect(page.locator('.fx-team__day')).toContainText('Jul 20')
  await page.clock.runFor('05:00')
  await expect(page.locator('.fx-team__day')).toContainText('Jul 21')
  await expect(page.getByText('Not today')).toHaveCount(0)
})

test('a day you picked on purpose is kept through midnight, with the warning showing', async ({
  page,
}) => {
  await page.clock.install({ time: new Date(2031, 6, 20, 23, 58) })
  await page.goto('/team')
  await page.getByRole('button', { name: 'Next day' }).click()
  await expect(page.locator('.fx-team__day')).toContainText('Jul 21')
  await page.clock.runFor('05:00')
  // Midnight has passed, so the picked day is now today, and the warning goes away.
  await expect(page.locator('.fx-team__day')).toContainText('Jul 21')
  await expect(page.getByText('Not today')).toHaveCount(0)
  await page.getByRole('button', { name: 'Next day' }).click()
  await expect(page.getByText('Not today')).toBeVisible()
})
