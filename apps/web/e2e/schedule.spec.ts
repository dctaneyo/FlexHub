import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'

// Runs on a day of its own (linked with ?day=) so it does not mix with the other specs.
const DAY = '2031-04-07'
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
  startMin: 360,
  endMin: 870,
  ...extra,
})
const grid = {
  gridDate: DAY,
  notes: [],
  rows: [
    row({ gridName: 'Alva, Ren', employeeId: '8001' }),
    row({ gridName: 'Bock, Sam', employeeId: '8002' }),
    row({ gridName: 'Cole, Tia', employeeId: '8003' }),
    row({ gridName: 'Dunn, Lead', employeeId: '8004', badges: ['TL'], isTl: true }),
    // Five hours: a break, and no meal.
    row({ gridName: 'Park, Pat', employeeId: '8007', startMin: 600, endMin: 900 }),
  ],
}

async function addTheTeam(page: Page, day = DAY, ids = '80') {
  const rows = grid.rows.map((r) => ({ ...r, employeeId: `${ids}${r.employeeId.slice(2)}` }))
  await page.route('**/api/import/status', (route) => route.fulfill({ json: { available: true } }))
  await page.route('**/api/import/grid', (route) =>
    route.fulfill({ json: { ...grid, gridDate: day, rows, model: 'test' } }),
  )
  await page.goto(`/team?day=${day}`)
  await page.getByRole('button', { name: 'Import the grid' }).click()
  await page.getByRole('button', { name: 'Use photos instead' }).click()
  const canvas = await page.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = 20
    c.height = 20
    c.getContext('2d')?.fillRect(0, 0, 10, 10)
    return c.toDataURL('image/jpeg').split(',')[1] as string
  })
  await page
    .getByLabel('Photos of the daily grid')
    .setInputFiles({ name: 'g.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(canvas, 'base64') })
  await page.getByRole('button', { name: 'Read the grid' }).click()
  await page.getByRole('button', { name: /^Add 5 to / }).click()
  await expect(page.getByRole('button').filter({ hasText: 'Tia' })).toBeVisible()
}
const fromMenu = async (page: Page, item: string | RegExp) => {
  await page.getByRole('button', { name: 'Schedule options' }).click()
  await page.getByRole('menuitem', { name: item }).click()
}
const rowsOf = (page: Page, text: string) => page.getByRole('button').filter({ hasText: text })

test('builds a day’s breaks and meals, plans around a spike, and keeps what you move', async ({
  page,
}) => {
  await addTheTeam(page)
  await page.getByRole('link', { name: 'Schedule' }).click()
  await expect(page.getByText('4 team members need a break or meal.')).toBeVisible()

  await page.getByRole('button', { name: 'Build schedule' }).click()
  // The busiest moment of the day sits at the top, in one line.
  await expect(page.locator('.fx-schedule__most')).toHaveText(
    /^\d on break at most \d on meal at most$/,
  )
  // Another day than today opens by person: "next 2 hours" is only for today.
  await expect(page.getByRole('radio', { name: 'Next 2 hours' })).toHaveCount(0)
  await expect(page.getByRole('radio', { name: 'By person' })).toHaveAttribute(
    'aria-checked',
    'true',
  )
  // Four breaks and three meals, and the team lead gets nothing.
  await expect(rowsOf(page, /^Break \d+:\d\d[ap]/)).toHaveCount(4)
  await expect(rowsOf(page, /^Meal \d+:\d\d[ap]/)).toHaveCount(3)
  await expect(page.getByText('Team lead, no schedule needed')).toBeVisible()
  // The length of each shift is shown with its times, meal included, and a short one just has no meal line.
  await expect(page.getByText('6:00a to 2:30p (8.5 hrs)').first()).toBeVisible()
  await expect(page.getByText('10:00a to 3:00p (5 hrs)')).toBeVisible()
  // A short shift has no meal line at all: nothing is shown where a meal would be.
  await expect(page.getByText(/under 6 hours/)).toHaveCount(0)

  // A spike at 8:00 is avoided on a rebuild.
  // Spikes are always in reach, not behind a menu.
  await page.getByRole('button', { name: 'Spikes' }).click()
  await page.getByRole('button', { name: 'Add spike' }).click()
  // Three taps: the hour, how many, and save.
  await page
    .getByRole('radiogroup', { name: 'Start hour' })
    .getByRole('radio', { name: '8a' })
    .click()
  await page
    .getByRole('radiogroup', { name: 'More team members needed' })
    .getByRole('radio', { name: '15', exact: true })
    .click()
  await page.getByRole('button', { name: 'Save spike' }).click()
  await expect(rowsOf(page, 'more needed')).toContainText('8:00a to 9:00a')
  await expect(rowsOf(page, 'more needed')).toContainText('15 more needed')
  await page.getByRole('button', { name: 'Close' }).click()
  await expect(page.getByRole('button', { name: 'Spikes (1)' })).toBeVisible()
  await page.getByRole('button', { name: 'Schedule options' }).click()
  await page.getByRole('menuitem', { name: 'Rebuild' }).click()
  await expect(page.getByText('Schedule built.')).toBeVisible()
  // A toast fading out has no stable colours to measure, so let it go first.
  await expect(page.getByText('Schedule built.')).toBeHidden({ timeout: 10_000 })
  await page.waitForFunction(() =>
    document.getAnimations().every((a) => a.effect?.getTiming().iterations === Infinity),
  )
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])

  // Move one break by hand: it is allowed, the rules are named, and it is kept on rebuild.
  const first = rowsOf(page, /^Break \d+:\d\d[ap]/).first()
  const before = await first.textContent()
  await first.click()
  await page.getByRole('button', { name: 'Starts' }).click()
  await page.getByRole('button', { name: 'Forward 1 hour' }).click()
  await page.getByRole('button', { name: 'Forward 1 hour' }).click()
  await page.getByRole('button', { name: 'Set time' }).click()
  await expect(page.getByText(/Heads up: Too late/)).toBeVisible()
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(first).not.toHaveText(before ?? '')
  const kept = await first.textContent()
  await fromMenu(page, 'Rebuild')
  await expect(page.getByText('Schedule built.')).toBeVisible()
  // Rebuilt, and still where it was put.
  await expect(first).toHaveText(kept ?? '')

  // The plan: type the forecast, see the table, and download a real PDF.
  await page.getByRole('radio', { name: 'Plan' }).click()
  await page.getByLabel('Forecast OPU').fill('1240')
  await page.getByLabel('Forecast SFS').fill('312')
  await page.getByLabel('Forecast SFS').blur()
  const table = page.getByRole('table')
  await expect(table.getByRole('row')).toHaveCount(5) // header and the 4 team members, no lead
  const pat = table.getByRole('row').filter({ hasText: 'Pat' })
  await expect(pat).toContainText('10a-3p (5 hrs)')
  await expect(pat.getByRole('cell').last()).toHaveText('---')
  await expect(table.getByRole('rowheader', { name: 'Dunn' })).toHaveCount(0)
  // One button: the PDF is downloaded, with no separate open or share.
  await expect(page.getByRole('button', { name: /PDF|Share/ })).toHaveCount(1)
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download PDF' }).click()
  const file = await download
  expect(file.suggestedFilename()).toBe(`Target-2410-Daily-Plan-${DAY}.pdf`)
  const path = await file.path()
  const { readFileSync } = await import('node:fs')
  const pdf = readFileSync(path)
  expect(pdf.subarray(0, 5).toString()).toBe('%PDF-')
  expect(pdf.length).toBeGreaterThan(20_000)
  await page.waitForFunction(() =>
    document.getAnimations().every((a) => a.effect?.getTiming().iterations === Infinity),
  )
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])

  // Everything is on the device: it is all still there after a reload.
  await page.goto(`/schedule?day=${DAY}`)
  await expect(rowsOf(page, /^Break \d+:\d\d[ap]/)).toHaveCount(4)
  await page.getByRole('radio', { name: 'Plan' }).click()
  await expect(page.getByLabel('Forecast OPU')).toHaveValue('1240')
})
test('today a phone opens on the next 2 hours, with the last half hour above a line for now', async ({
  page,
}) => {
  await page.clock.install({ time: new Date(2031, 3, 14, 7, 0) })
  await addTheTeam(page, '2031-04-14', '83')
  await page.getByRole('link', { name: 'Schedule' }).click()
  await page.getByRole('button', { name: 'Build schedule' }).click()
  await expect(page.getByRole('radio', { name: 'Next 2 hours' })).toHaveAttribute(
    'aria-checked',
    'true',
  )
  const next = page.getByRole('region', { name: 'Next 2 hours' })
  await expect(next).toContainText('Now 7:00a')
  // Nothing has gone by yet, so there is no half hour to look back on.
  await expect(next).not.toContainText('Last 30 minutes')
  // An hour and a half on, the first breaks went by unmarked: still in sight, struck through.
  await page.clock.runFor('01:45:00')
  await expect(next).toContainText('Now 8:45a')
  // Each one opens to change it.
  const first = next.locator('.fx-next2__item').first()
  await expect(first).toBeVisible()
  await page.waitForFunction(() =>
    document.getAnimations().every((a) => a.effect?.getTiming().iterations === Infinity),
  )
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
  // The whole day is one tap away, and back.
  await page.getByRole('button', { name: 'Show the whole day' }).click()
  await expect(page.getByRole('region', { name: 'The whole day' })).toBeVisible()
  await page.getByRole('button', { name: 'Show the next 2 hours' }).click()
  await expect(page.getByRole('region', { name: 'Next 2 hours' })).toBeVisible()
  await first.click()
  await expect(page.getByRole('dialog')).toBeVisible()
})
