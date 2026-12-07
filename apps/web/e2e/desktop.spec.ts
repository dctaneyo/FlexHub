import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'

// On a desktop window the screens use the width instead of staying a phone-sized column.
const DAY = '2031-09-01'
test.beforeEach(({ browserName }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop-light' || browserName !== 'chromium', 'desktop only')
})

const names = [
  'Alva, Ren',
  'Bock, Sam',
  'Cole, Tia',
  'Dunn, Uma',
  'Eng, Wes',
  'Fox, Zoe',
  'Gray, Kai',
  'Hale, Moe',
]
const rows = names.map((gridName, i) => ({
  group: 'FULFILLMENT',
  gridName,
  employeeId: String(9600 + i),
  badges: [],
  isTl: false,
  warnings: [],
  startMin: 360,
  endMin: 870,
}))

async function importTeam(page: Page) {
  await page.route('**/api/import/status', (route) => route.fulfill({ json: { available: true } }))
  await page.route('**/api/import/grid', (route) =>
    route.fulfill({ json: { gridDate: DAY, notes: [], rows, model: 'test' } }),
  )
  await page.goto(`/team?day=${DAY}`)
  await page.getByRole('button', { name: 'Import from photos' }).click()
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
  await page.getByRole('button', { name: /^Add 8 to / }).click()
  await expect(page.getByRole('button').filter({ hasText: /^Moe/ })).toBeVisible()
}

type Box = { x: number; y: number; width: number; height: number }
const box = async (page: Page, selector: string): Promise<Box> => {
  const b = await page.locator(selector).first().boundingBox()
  if (!b) throw new Error(`${selector} is not on the page`)
  return b
}
/** The distinct left edges of a set of elements, rounded, so "how many columns" is a count. */
const columns = async (page: Page, selector: string) => [
  ...new Set(
    await page
      .locator(selector)
      .evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().x))),
  ),
]
const noSidewaysScroll = async (page: Page) =>
  expect(
    await page.evaluate(() => document.querySelector('#main')?.scrollWidth ?? 0),
    'no sideways scrolling',
  ).toBeLessThanOrEqual(
    (await page.evaluate(() => document.querySelector('#main')?.clientWidth ?? 0)) + 1,
  )

test('the desktop layout uses the width on every screen', async ({ page }) => {
  await importTeam(page)

  // Team: the content fills the window beside the rail, and the roster runs in two columns.
  const content = await box(page, '.fx-shell__content')
  expect(content.width).toBeGreaterThan(1000)
  expect(content.x).toBeLessThan(200)
  expect((await columns(page, '.fx-roster__row')).length).toBe(2)
  await noSidewaysScroll(page)

  // Schedule: the controls on the left and the schedule beside them.
  await page.getByRole('link', { name: 'Schedule' }).click()
  await page.getByRole('button', { name: 'Build schedule' }).click()
  await expect(page.getByText('Schedule built.')).toBeVisible()
  const side = await box(page, '.fx-schedule__side')
  const main = await box(page, '.fx-schedule__main')
  expect(main.x).toBeGreaterThanOrEqual(side.x + side.width)
  expect(Math.abs(main.y - side.y)).toBeLessThan(40)
  expect(main.width).toBeGreaterThan(600)
  expect((await columns(page, '.fx-schedule__main .fx-roster__row')).length).toBe(2)
  await page.getByRole('radio', { name: 'Plan' }).click()
  await expect(page.getByRole('table')).toBeVisible()
  await noSidewaysScroll(page)
  await page.waitForFunction(() => document.getAnimations().length === 0)
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])

  // Batches: a grid of six or more across, and the log beside it.
  await page.getByRole('link', { name: 'Batches' }).click()
  await page.getByRole('radio', { name: 'Grid' }).click()
  const tiles = await page
    .locator('.fx-tile')
    .evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().y)))
  expect(tiles.filter((y) => y === tiles[0]).length).toBeGreaterThanOrEqual(6)
  await page.locator('.fx-tile').first().click()
  await expect(page.getByRole('heading', { name: 'Batch log' })).toBeVisible()
  // The grid takes the whole width, and the log goes under it.
  const gridBox = await box(page, '.fx-batches__main')
  const logBox = await box(page, '.fx-batches__aside')
  expect(gridBox.width).toBeGreaterThan(1000)
  expect(logBox.y).toBeGreaterThanOrEqual(gridBox.y + gridBox.height)
  await noSidewaysScroll(page)
  await page.getByRole('radio', { name: 'List' }).click()
  await expect(page.getByRole('button', { name: 'Stop timer for Kai' })).toBeVisible()
  // The list is narrow, so the log sits beside it.
  const listBox = await box(page, '.fx-batches__main')
  const besideLog = await box(page, '.fx-batches__aside')
  expect(besideLog.x).toBeGreaterThanOrEqual(listBox.x + listBox.width)
  expect(besideLog.y - listBox.y).toBeLessThan(120)
  await noSidewaysScroll(page)
  await page.waitForFunction(() => document.getAnimations().length === 0)
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])

  // Notes: what is still open beside what was written on the day.
  await page.getByRole('link', { name: 'Notes' }).click()
  const note = async (text: string, task: boolean) => {
    await page.getByRole('button', { name: 'New note' }).click()
    await page.getByLabel('Note', { exact: true }).fill(text)
    if (task) await page.getByRole('switch', { name: /Task/ }).click()
    await page.getByRole('button', { name: 'Save', exact: true }).click()
  }
  await note('Order more tape', true)
  await page.getByRole('button', { name: 'Next day' }).click()
  await note('Walked the dock', false)
  await expect(page.getByRole('heading', { name: 'Still open' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'This day' })).toBeVisible()
  const open = await box(page, '[aria-labelledby="carried-h"]')
  const today = await box(page, '[aria-labelledby="today-h"]')
  expect(today.x).toBeGreaterThanOrEqual(open.x + open.width)
  expect(Math.abs(today.y - open.y)).toBeLessThan(5)
  await noSidewaysScroll(page)
})
