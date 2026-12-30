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

async function importTeam(page: Page, day = DAY, idBase = 9600) {
  const mine = rows.map((r, i) => ({ ...r, employeeId: String(idBase + i) }))
  await page.route('**/api/import/status', (route) => route.fulfill({ json: { available: true } }))
  await page.route('**/api/import/grid', (route) =>
    route.fulfill({ json: { gridDate: day, notes: [], rows: mine, model: 'test' } }),
  )
  await page.goto(`/team?day=${day}`)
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
  await page.getByRole('button', { name: /^Add 8 to / }).click()
  await expect(page.getByRole('button').filter({ hasText: /^Moe/ })).toBeVisible()
}

type Box = { x: number; y: number; width: number; height: number }
const box = async (page: Page, selector: string): Promise<Box> => {
  const b = await page.locator(selector).first().boundingBox()
  if (!b) throw new Error(`${selector} is not on the page`)
  return b
}
const noSidewaysScroll = async (page: Page) =>
  expect(
    await page.evaluate(() => document.querySelector('#main')?.scrollWidth ?? 0),
    'no sideways scrolling',
  ).toBeLessThanOrEqual(
    (await page.evaluate(() => document.querySelector('#main')?.clientWidth ?? 0)) + 1,
  )

test('the desktop layout uses the width on every screen', async ({ page }) => {
  await importTeam(page)

  // Team: a table across the window, with a panel beside it that runs to 12px above the bottom.
  const content = await box(page, '.fx-shell__content')
  expect(content.width).toBeGreaterThan(1000)
  expect(content.x).toBeLessThan(200)
  await expect(page.getByRole('table')).toBeVisible()
  const teamPanel = page.getByRole('complementary', { name: 'Team details' })
  const teamBox = await teamPanel.boundingBox()
  expect(Math.round((teamBox?.y ?? 0) + (teamBox?.height ?? 0))).toBe(
    (page.viewportSize()?.height ?? 0) - 12,
  )
  await page.getByRole('button', { name: /^Ren$/ }).click()
  await teamPanel.getByRole('button', { name: /^More/ }).click()
  await expect(teamPanel.getByRole('button', { name: 'Change shift' })).toBeVisible()
  await noSidewaysScroll(page)

  // Schedule: the controls across the top, and the timeline using the whole width below them.
  await page.getByRole('link', { name: 'Schedule' }).click()
  await page.getByRole('button', { name: 'Build schedule' }).click()
  await expect(page.getByText('Schedule built.')).toBeVisible()
  const side = await box(page, '.fx-schedule__side')
  const main = await box(page, '.fx-schedule__main')
  expect(main.y).toBeGreaterThanOrEqual(side.y + side.height)
  expect(main.width).toBeGreaterThan(900)
  await expect(page.locator('.fx-timeline')).toBeVisible()
  expect((await box(page, '.fx-timeline__grid')).width).toBeGreaterThan(900)
  await page.getByRole('radio', { name: 'Plan' }).click()
  await expect(page.getByRole('table')).toBeVisible()
  await noSidewaysScroll(page)
  await page.waitForFunction(() =>
    document.getAnimations().every((a) => a.effect?.getTiming().iterations === Infinity),
  )
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])

  // Floor: the grid fills the width beside a panel, and a click picks a person for the panel.
  await page.getByRole('link', { name: 'Floor' }).click()
  await expect(page.locator('.fx-tile').first()).toBeVisible()
  const tiles = await page
    .locator('.fx-tile')
    .evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().y)))
  expect(tiles.filter((y) => y === tiles[0]).length).toBeGreaterThanOrEqual(4)
  const gridBox = await box(page, '.fx-floor__main')
  expect(gridBox.width).toBeGreaterThan(700)
  await expect(page.getByRole('complementary', { name: 'Floor details' })).toBeVisible()
  // The panel runs to 12px above the bottom of the window, however little is in it.
  const floorBox = await page.getByRole('complementary', { name: 'Floor details' }).boundingBox()
  expect(Math.round((floorBox?.y ?? 0) + (floorBox?.height ?? 0))).toBe(
    (page.viewportSize()?.height ?? 0) - 12,
  )
  await noSidewaysScroll(page)
  await page.locator('.fx-tile').first().click()
  await expect(page.getByRole('menu')).toHaveCount(0)
  await page.getByRole('button', { name: 'Start timer' }).click()
  await expect(page.locator('.fx-tile__clock')).toHaveCount(1)
  await page.getByRole('button', { name: 'Stop timer' }).click()
  await expect(page.locator('.fx-tile__clock')).toHaveCount(0)
  await page.getByRole('button', { name: 'History', exact: true }).click()
  await expect(page.getByRole('region', { name: 'Batch history' })).toBeVisible()
  await page.getByRole('button', { name: 'Close' }).click()
  await page.waitForFunction(() =>
    document.getAnimations().every((a) => a.effect?.getTiming().iterations === Infinity),
  )
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])

  // Notes: what is still open beside what was written on the day.
  await page.getByRole('link', { name: 'Notes' }).click()
  // The cursor is waiting on the day's last line: just type.
  const cursor = page.locator('[data-line]:focus')
  const note = async (text: string, task: boolean) => {
    await expect(cursor).toBeFocused()
    await page.keyboard.type(text)
    if (task) await page.getByRole('button', { name: 'Task', exact: true }).click()
    await page.getByRole('button', { name: 'Done', exact: true }).click()
    await expect(cursor).toHaveCount(0)
  }
  await note('Order more tape', true)
  await page.waitForTimeout(600)
  await page.getByRole('button', { name: 'Next day' }).click()
  await page.getByRole('button', { name: 'New line' }).or(page.locator('.fx-notes__more')).click()
  await note('Walked the dock', false)
  await expect(page.getByRole('heading', { name: 'Still open' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'This day' })).toBeVisible()
  const open = await box(page, '[aria-labelledby="carried-h"]')
  const today = await box(page, '[aria-labelledby="today-h"]')
  expect(today.x).toBeGreaterThanOrEqual(open.x + open.width)
  expect(Math.abs(today.y - open.y)).toBeLessThan(5)
  await noSidewaysScroll(page)
})
test('on a computer the grid can be pasted the moment the import opens', async ({ page }) => {
  await page.goto('/team?day=2032-02-20')
  await page.getByRole('button', { name: 'Import the grid' }).click()
  const box = page.getByRole('dialog', { name: 'Import the daily grid' }).getByLabel('Daily grid')
  // The box has the cursor already, so Ctrl+V or Cmd+V goes straight in.
  await expect(box).toBeFocused()
  await page.keyboard.insertText(
    'Fulfillment1\nFulfillment\nFulfillment\nAaa, Pat (7301)6a-230p (8.00)',
  )
  await expect(box).toHaveValue(/Aaa, Pat/)
  // And a paste that lands anywhere else in the sheet still reaches the box.
  await box.fill('')
  await page
    .getByRole('heading', { name: 'Import the daily grid' })
    .focus()
    .catch(() => {})
  await page.evaluate(() => {
    const data = new DataTransfer()
    data.setData(
      'text/plain',
      'Fulfillment1\nFulfillment\nFulfillment\nBbb, Sam (7302)7a-330p (8.00)',
    )
    ;(document.querySelector('[role="dialog"]') as HTMLElement).dispatchEvent(
      new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }),
    )
  })
  await expect(box).toHaveValue(/Bbb, Sam/)
  await page.getByRole('button', { name: 'Read the grid' }).click()
  await expect(page.getByRole('dialog', { name: 'Check the team' })).toContainText('1 team members')
})
test('on an iPhone Duo, folded, open and held upright, nothing scrolls sideways and Team reads in order', async ({
  page,
  browser,
}) => {
  const day = '2031-09-02'
  await importTeam(page, day, 9620)
  const signedIn = await page.context().storageState()
  // The CSS sizes Safari reports: folded 466x678, open 890x626, and open held upright 626x890.
  for (const [w, h] of [
    [466, 678],
    [890, 626],
    [626, 890],
  ] as const) {
    const ctx = await browser.newContext({
      storageState: signedIn,
      viewport: { width: w, height: h },
      isMobile: true,
      hasTouch: true,
    })
    const duo = await ctx.newPage()
    // Team first, so this device has the day before the other screens are looked at.
    for (const screen of ['team', 'floor', 'schedule', 'team']) {
      await duo.goto(`/${screen}?day=${day}`)
      await expect(duo.getByRole('main')).toBeVisible()
      if (screen === 'team') await expect(duo.getByText('Moe').first()).toBeVisible()
      else await expect(duo.locator('.fx-loading')).toHaveCount(0)
      const sideways = await duo.evaluate(() => {
        const main = document.querySelector('#main') as HTMLElement
        return Math.max(
          document.documentElement.scrollWidth - document.documentElement.clientWidth,
          main.scrollWidth - main.clientWidth,
        )
      })
      expect(sideways, `${screen} at ${w}x${h}`).toBeLessThanOrEqual(0)
    }
    // Team: Import and Add TM, then the count, on the left; the menu at the end of that line.
    const middle = (b: { y: number; height: number } | null) => (b?.y ?? 0) + (b?.height ?? 0) / 2
    const importBox = await duo.getByRole('button', { name: 'Import the grid' }).boundingBox()
    const count = await duo.locator('.fx-team__count').boundingBox()
    const menu = await duo.getByRole('button', { name: 'More for the team' }).boundingBox()
    expect(Math.abs(middle(count) - middle(importBox)), `count at ${w}x${h}`).toBeLessThan(12)
    expect(Math.abs(middle(menu) - middle(importBox)), `menu at ${w}x${h}`).toBeLessThan(12)
    expect(count?.x).toBeGreaterThan(importBox?.x ?? 0)
    // With nobody added, Import and Add TM sit at the left like every screen's buttons.
    await duo.goto('/team?day=2031-09-03')
    const nav = await duo.getByRole('navigation', { name: 'Main' }).boundingBox()
    const empty = await duo.getByRole('button', { name: 'Import the grid' }).boundingBox()
    if (w >= 768)
      expect((empty?.x ?? 0) - ((nav?.x ?? 0) + (nav?.width ?? 0)), `${w}x${h}`).toBeLessThan(48)
    await ctx.close()
  }
})
