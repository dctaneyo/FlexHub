import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'

test.beforeEach(({ browserName }, testInfo) => {
  test.skip(
    testInfo.project.name !== 'phone-light' || browserName !== 'chromium',
    'phone-light only',
  )
})
const ids = [
  { day: '2031-12-02', ids: ['9801', '9802', '9803'] },
  { day: '2031-12-03', ids: ['9811', '9812', '9813'] },
  { day: '2031-12-04', ids: ['9821', '9822', '9823'] },
  { day: '2031-12-05', ids: ['9831', '9832', '9833'] },
  { day: '2031-12-06', ids: ['9841', '9842', '9843'] },
  { day: '2031-12-12', ids: ['9891', '9892', '9893'] },
  { day: '2031-12-13', ids: ['9941', '9942', '9943'] },
  { day: '2031-12-22', ids: ['9761', '9762', '9763'] },
]
const row = (gridName: string, employeeId: string) => ({
  group: 'FULFILLMENT',
  gridName,
  employeeId,
  badges: [],
  isTl: false,
  warnings: [],
  startMin: 360,
  endMin: 870,
})
/** Three people on 6:00a to 2:30p, 7:00 by the clock, with the day's breaks and meals built. */
async function setup(page: Page, which: 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7) {
  const { day, ids: who } = ids[which] as (typeof ids)[number]
  const [y, mo, dd] = day.split('-').map(Number) as [number, number, number]
  await page.clock.install({ time: new Date(y, mo - 1, dd, 7, 0) })
  const rows = [
    row('Alva, Ren', who[0] as string),
    row('Bock, Sam', who[1] as string),
    row('Cole, Tia', who[2] as string),
  ]
  await page.route('**/api/import/status', (route) => route.fulfill({ json: { available: true } }))
  await page.route('**/api/import/grid', (route) =>
    route.fulfill({ json: { gridDate: day, notes: [], rows, model: 'test' } }),
  )
  await page.goto('/team')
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
  await page.getByRole('button', { name: /^Add 3 to / }).click()
  await expect(page.getByRole('button').filter({ hasText: /^Tia/ })).toBeVisible()
  await page.getByRole('link', { name: /^Schedule/ }).click()
  await page.getByRole('button', { name: 'Build schedule' }).click()
  await expect(page.getByText('Schedule built.')).toBeVisible()
}
const tile = (page: Page, name: string) =>
  page
    .locator('.fx-tile')
    .filter({ has: page.locator('.fx-tile__name', { hasText: new RegExp(`^${name}$`) }) })
test('the floor says what is coming, sends people out and brings them back', async ({ page }) => {
  await setup(page, 0)
  // Early on, tiles are just names.
  await page.getByRole('link', { name: /^Floor/ }).click()
  await expect(tile(page, 'Ren').locator('.fx-tile__clock')).toHaveCount(0)
  // Just after 8:00 the first break is due and the next ones are close.
  await page.clock.runFor('01:10:00')
  const due = page
    .locator('.fx-tile:has(.fx-strip__mark[data-kind="break"][data-state="soon"])')
    .first()
  await expect(due).toBeVisible()
  const who = (await due.locator('.fx-tile__name').textContent()) ?? ''
  await expect(page.locator('.fx-tile', { hasText: /Break \d+:\d\d[ap]/ }).first()).toBeVisible()
  await page.waitForFunction(() =>
    document.getAnimations().every((a) => a.effect?.getTiming().iterations === Infinity),
  )
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
  // One tap on a name opens their day with everything that can be done for them.
  await due.click()
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Start timer' })).toBeVisible()
  // The rest of what can be done sits under More.
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Change shift' })).toHaveCount(
    0,
  )
  // On a phone More is a sheet of its own on top, so this one stays short.
  await page.getByRole('dialog').getByRole('button', { name: /^More/ }).click()
  const more = page.getByRole('dialog', { name: /^More for/ })
  await expect(more.getByRole('button', { name: 'Change shift' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(more).toHaveCount(0)
  await page.getByRole('dialog').getByRole('button', { name: 'Send Break' }).click()
  await expect(page.getByText(`${who} break taken`)).toBeVisible()
  await expect(tile(page, who)).toContainText('On break')
  await expect(tile(page, who)).toHaveAttribute('data-away', 'true')
  // The stats count who is out, and Team shows the same on their row.
  await expect(page.locator('.fx-stat').filter({ hasText: 'Break' })).toContainText('1')
  await page.getByRole('link', { name: /^Team/ }).click()
  await expect(page.getByRole('button').filter({ hasText: new RegExp(`^${who}`) })).toContainText(
    'On break',
  )
  // Import is the main button there; adding by hand sits beside it.
  await expect(page.getByRole('button', { name: 'Import the grid' })).toHaveAttribute(
    'data-variant',
    'primary',
  )
  await page.getByRole('link', { name: /^Floor/ }).click()
  // Back from the break: the tile goes quiet, and Undo puts the break back out.
  await tile(page, who).click()
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Send Break' })).toHaveCount(0)
  await page.getByRole('dialog').getByRole('button', { name: 'Back from break' }).click()
  await expect(tile(page, who)).not.toContainText('On break')
  await expect(page.getByText(`${who} is back from break`)).toBeVisible()
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(tile(page, who)).toContainText('On break')
})
test('a break that was missed can be marked taken, and someone can be sent home or called out', async ({
  page,
}) => {
  await setup(page, 1)
  await page.getByRole('link', { name: /^Floor/ }).click()
  await page.clock.runFor('01:10:00')
  const due = page
    .locator('.fx-tile:has(.fx-strip__mark[data-kind="break"][data-state="soon"])')
    .first()
  await expect(due).toBeVisible()
  const who = (await due.locator('.fx-tile__name').textContent()) ?? ''
  // A due break offers "already taken" right away, right away: it may have happened unmarked.
  // Marking it taken after the fact does not send them on a break.
  await due.click()
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Send Break' })).toBeVisible()
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Log break' })).toBeVisible()
  await page.getByRole('dialog').getByRole('button', { name: 'Log break' }).click()
  await expect(
    tile(page, who).locator('.fx-strip__mark[data-kind="break"][data-state="soon"]'),
  ).toHaveCount(0)
  await expect(tile(page, who)).not.toContainText('On break')
  // Called out: they come off the floor, and Undo brings them back.
  await tile(page, who).click()
  await page.getByRole('dialog').getByRole('button', { name: /^More/ }).click()
  const more = page.getByRole('dialog', { name: /^More for/ })
  await expect(more.getByRole('button', { name: 'Early out' })).toBeVisible()
  await more.getByRole('button', { name: 'Called out' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(tile(page, who)).toHaveCount(0)
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(tile(page, who)).toBeVisible()
  // Early out: they leave the floor at once. The tile moves to those not on shift now, and says
  // the minute they were sent.
  await tile(page, who).click()
  await page.getByRole('dialog').getByRole('button', { name: /^More/ }).click()
  await more.getByRole('button', { name: 'Early out' }).click()
  await expect(tile(page, who)).toHaveCount(0)
  await page.getByRole('button', { name: /^Show \d+ not on shift now/ }).click()
  await expect(tile(page, who)).toContainText(/Early out \d+:\d\d[ap]/)
})
test('the menu shows the whole day, and a break missed an hour ago is asked about and can be marked done', async ({
  page,
}) => {
  await setup(page, 2)
  await page.getByRole('link', { name: /^Floor/ }).click()
  await page.clock.runFor('01:10:00')
  const due = page
    .locator('.fx-tile:has(.fx-strip__mark[data-kind="break"][data-state="soon"])')
    .first()
  await expect(due).toBeVisible()
  // Tapping a name shows their day: when it starts, the break, the meal and when it ends.
  await due.click()
  const day = page.getByRole('dialog').getByRole('group', { name: /'s day$/ })
  await expect(day).toContainText('Break')
  await expect(day).toContainText('Meal')
  await expect(day).toContainText('2:30p')
  await expect(day.locator('.fx-strip__mark')).toHaveCount(2)
  await page.keyboard.press('Escape')
  // An hour later a break is no longer "due". Where the meal is more than an hour off, the tile
  // asks, and the menu can mark it done. Where the meal is within the hour there is nothing to ask:
  // the break was cleared as missed on its own.
  await page.clock.runFor('01:10:00')
  const asked = page.locator('.fx-tile:has(.fx-strip__mark[data-state="lapsed"])').first()
  await expect(asked).toBeVisible()
  // Nothing is written on it: the time is only struck through.
  await expect(asked).not.toContainText('missed')
  await expect(asked.locator('.fx-tile__sub[data-struck]')).toHaveText(/^Break \d+:\d\d[ap]$/)
  const who = (await asked.locator('.fx-tile__name').textContent()) ?? ''
  await expect(asked.locator('.fx-strip__mark[data-kind="break"][data-state="soon"]')).toHaveCount(
    0,
  )
  // Whoever has the earliest meal had their break cleared on its own: it shows as done, not asked.
  const cleared = page.locator(
    '.fx-tile:has(.fx-strip__mark[data-kind="break"][data-state="taken"])',
  )
  await expect(cleared).toHaveCount(1)
  const auto = (await cleared.locator('.fx-tile__name').textContent()) ?? ''
  await expect(tile(page, auto).locator('.fx-strip__mark[data-state="lapsed"]')).toHaveCount(0)
  // A break that looks missed asks right away, with both answers on the first page.
  await asked.click()
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Start timer' })).toBeVisible()
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Log break' })).toBeVisible()
  // A paid break taken and one skipped come to the same, so there is only "done".
  await expect(page.getByRole('dialog').getByRole('button', { name: /skip/i })).toHaveCount(0)
  await page.getByRole('dialog').getByRole('button', { name: 'Log break' }).click()
  await expect(page.getByText(`${who} break taken`)).toBeVisible()
  await expect(tile(page, who).locator('.fx-strip__mark[data-state="lapsed"]')).toHaveCount(0)
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(tile(page, who).locator('.fx-strip__mark[data-state="lapsed"]')).toHaveCount(1)
  // The one cleared on its own shows as done too: a tick, never a cross, and nothing to correct.
  await tile(page, auto).click()
  await expect(page.getByRole('dialog').getByRole('group', { name: /'s day$/ })).toContainText(
    'done',
  )
  await expect(
    page
      .getByRole('dialog')
      .getByRole('group', { name: /'s day$/ })
      .locator('[data-icon="close"]'),
  ).toHaveCount(0)
  await expect(
    page.getByRole('dialog').getByRole('button', { name: 'Break was taken' }),
  ).toHaveCount(0)
  await page.keyboard.press('Escape')
  // Later, when their meal comes within the hour, the same happens for the rest.
  await page.clock.runFor('00:50:00')
  await expect(page.locator('.fx-tile:has(.fx-strip__mark[data-state="lapsed"])')).toHaveCount(0)
})
test('the hint under the tiles goes away once the menu has been used a few times', async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem('flexhub.floorHint', '5'))
  await setup(page, 3)
  await page.getByRole('link', { name: /^Floor/ }).click()
  await expect(page.getByText('Hold a timer to adjust it.')).toBeVisible()
  await tile(page, 'Ren').click()
  await page.keyboard.press('Escape')
  await expect(page.getByText('Hold a timer to adjust it.')).toHaveCount(0)
})
test('a meal pill is filled from 30 minutes out, with or without a timer running, and nothing flashes', async ({
  page,
}) => {
  await setup(page, 4)
  await page.getByRole('link', { name: /^Floor/ }).click()
  // Meals land from 10:00a. At 9:35 the first is 25 minutes off: its pill is filled.
  await page.clock.runFor('02:35:00')
  const soon = page
    .locator('.fx-tile:has(.fx-strip__mark[data-kind="meal"][data-state="soon"])', {
      hasText: /Meal \d+:\d\d[ap]/,
    })
    .first()
  await expect(soon).toBeVisible()
  await expect(soon.locator('.fx-strip__mark[data-kind="meal"][data-state="soon"]')).toBeVisible()
  const who = (await soon.locator('.fx-tile__name').textContent()) ?? ''
  // Within 15 minutes it is the same: the pill is filled, and nothing moves.
  await page.clock.runFor('00:15:00')
  const near = page.locator('.fx-tile', {
    has: page.locator('.fx-tile__name', { hasText: new RegExp(`^${who}$`) }),
  })
  await expect(near).toContainText(/Meal \d+:\d\d[ap]/)
  // The same while their timer runs: the timer keeps its color, the meal still speaks.
  await near.click()
  await page.getByRole('dialog').getByRole('button', { name: 'Start timer' }).click()
  await expect(near.locator('.fx-tile__clock')).toBeVisible()
  await expect(near.locator('.fx-strip__mark[data-kind="meal"][data-state="soon"]')).toBeVisible()
  await expect(near).toHaveAttribute('data-status', 'ok')
  // Once it is due, the time it was planned for is on the tile.
  await page.clock.runFor('00:12:00')
  await expect(near).toContainText(/Meal \d+:\d\da/)
  // Stop the timer, and the menu leads with the meal: send it, or say it already happened.
  await near.click()
  await expect(near.locator('.fx-tile__clock')).toHaveCount(0)
  await near.click()
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Send Meal' })).toBeVisible()
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Log meal' })).toBeVisible()
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Start timer' })).toBeVisible()
})
test('those going home within the hour sit above a line, those coming in below it, and a start is 5 minutes early', async ({
  page,
}) => {
  const day = '2031-12-07'
  await page.clock.install({ time: new Date(2031, 11, 7, 7, 0) })
  const rows = [
    { ...row('Alva, Lou', '9851'), startMin: 360, endMin: 480 },
    { ...row('Bock, Ren', '9852'), startMin: 360, endMin: 870 },
    { ...row('Cole, Eli', '9853'), startMin: 470, endMin: 960 },
    { ...row('Dunn, Zoe', '9854'), startMin: 540, endMin: 1000 },
  ]
  await page.route('**/api/import/status', (route) => route.fulfill({ json: { available: true } }))
  await page.route('**/api/import/grid', (route) =>
    route.fulfill({ json: { gridDate: day, notes: [], rows, model: 'test' } }),
  )
  await page.goto('/team')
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
  await page.getByRole('button', { name: /^Add 4 to / }).click()
  await expect(page.getByRole('button').filter({ hasText: /^Zoe/ })).toBeVisible()
  await page.getByRole('link', { name: /^Floor/ }).click()
  const top = async (name: string) => (await tile(page, name).boundingBox())?.y ?? -1
  const line = (text: string) => page.locator('.fx-tiles__divider', { hasText: text })
  // Going home within the hour is first, with the end time on the tile.
  await expect(tile(page, 'Lou')).toContainText('–8a')
  await expect(line('Going home within the hour')).toBeVisible()
  // An arrow points up at the tiles above the line, and down at those below the other one.
  await expect(line('Going home').locator('[data-icon="chevron-up"]')).toBeVisible()
  expect(await top('Lou')).toBeLessThan((await line('Going home').boundingBox())?.y ?? 0)
  expect(await top('Ren')).toBeGreaterThan((await line('Going home').boundingBox())?.y ?? 0)
  // Coming in within the hour is last, quieter, with the start time.
  await expect(line('Coming in within the hour')).toBeVisible()
  await expect(line('Coming in').locator('[data-icon="chevron-down"]')).toBeVisible()
  await expect(tile(page, 'Eli')).toContainText('7:50a')
  await expect(tile(page, 'Eli')).toHaveAttribute('data-arriving', 'true')
  expect(await top('Eli')).toBeGreaterThan((await line('Coming in').boundingBox())?.y ?? 0)
  // Two hours off is not on the floor yet.
  await expect(tile(page, 'Zoe')).toHaveCount(0)
  // Team members may clock in 5 minutes early, so at 7:45 Eli is on the floor like anyone else.
  await page.clock.runFor('00:45:00')
  await expect(line('Coming in within the hour')).toHaveCount(0)
  await expect(tile(page, 'Eli')).not.toHaveAttribute('data-arriving', 'true')
})
test('a meal not taken at 5.75 hours shows on the Floor, quietly and in red, and can only be sent or marked taken', async ({
  page,
}) => {
  await setup(page, 5)
  // Shifts start at 6:00a, so 5.75 hours in is 11:45a and the 6 hour mark is noon. It is 7:00 now.
  await page.clock.runFor('04:50:00')
  // A live card floats over every screen: how many, by when, and the minutes left.
  await page.getByRole('link', { name: /^Floor/ }).click()
  const live = page.getByRole('region', { name: 'Meal compliance' })
  await expect(live).toBeVisible()
  await expect(live).toContainText('3 meals by 12:00p')
  await expect(live).toContainText('10 min left')
  // It stays on other screens, and the Floor tab carries the number too.
  await page.getByRole('link', { name: /^Notes/ }).click()
  await expect(live).toBeVisible()
  await expect(page.getByRole('link', { name: /^Floor/ }).locator('.fx-tab__badge')).toBeVisible()
  // Show lists them, each with Send Meal.
  await live.getByRole('button', { name: 'Show' }).click()
  const due = page.getByRole('dialog', { name: 'Meals due' })
  await expect(due.getByRole('button', { name: /^Send Meal for/ })).toHaveCount(3)
  await page.keyboard.press('Escape')
  await page.getByRole('link', { name: /^Floor/ }).click()
  const hot = page.locator('.fx-tile[data-compliance="true"]')
  await expect(hot).toHaveCount(3)
  // On the tile it is the one line, in red, saying by when.
  await expect(hot.first()).toHaveAttribute('data-next', 'risk')
  await expect(hot.first().locator('.fx-tile__next')).toHaveText('Meal by 12:00p')
  await expect(hot.first().locator('.fx-tile__sub')).toHaveText('Meal compliance')
  // Start timer first, then the meal, then "already taken". A meal can never be skipped.
  await hot.first().click()
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Start timer' })).toBeVisible()
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Send Meal' })).toBeVisible()
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Log meal' })).toBeVisible()
  await expect(page.getByRole('dialog').getByRole('button', { name: /^Skip meal/ })).toHaveCount(0)
  await expect(page.getByRole('dialog').getByRole('button', { name: /^Skip meal/ })).toHaveCount(0)
  await page.keyboard.press('Escape')
  // Sending each one clears it; when the last is sent, the screen goes quiet.
  for (let left = 3; left > 0; left--) {
    await expect(hot).toHaveCount(left)
    await hot.first().click()
    await page.getByRole('dialog').getByRole('button', { name: 'Send Meal' }).click()
  }
  await expect(live).toHaveCount(0)
  await expect(hot).toHaveCount(0)
  // Someone not logging meals can switch the warning off: the card and the red are gone.
  const warn = () => page.getByRole('switch', { name: /Warn when someone nears 6 hours/ })
  await page.goto('/settings')
  await expect(warn()).toBeChecked()
  await warn().click()
  await expect(warn()).not.toBeChecked()
  await page.getByRole('link', { name: /^Floor/ }).click()
  await expect(live).toHaveCount(0)
  await expect(page.locator('.fx-tile[data-compliance]')).toHaveCount(0)
  // Every test shares the account, so it goes back on.
  await page.goto('/settings')
  await warn().click()
  await expect(warn()).toBeChecked()
  await page.waitForTimeout(600)
})

test('on a phone a name opens their day in a sheet, where the shift can be changed and undone', async ({
  page,
}) => {
  await setup(page, 6)
  await page.getByRole('link', { name: /^Floor/ }).click()
  await tile(page, 'Ren').click()
  const sheet = page.getByRole('dialog', { name: 'Ren' })
  await expect(sheet).toContainText('6a–2:30p')
  await expect(sheet.getByRole('group', { name: "Ren's day" })).toContainText('2:30p')
  // Every button in the sheet, and in More on top of it, is a full-size tap target.
  const small = (dialog: typeof sheet) =>
    dialog
      .getByRole('button')
      .evaluateAll((els) =>
        els
          .map((el) => ({ t: el.textContent?.trim(), h: el.getBoundingClientRect().height }))
          .filter((b) => b.h > 0 && b.h < 47.5),
      )
  expect(await small(sheet)).toEqual([])
  await sheet.getByRole('button', { name: /^More/ }).click()
  const more = page.getByRole('dialog', { name: 'More for Ren' })
  await expect(more.getByRole('button', { name: 'Change shift' })).toBeVisible()
  expect(await small(more)).toEqual([])
  await more.getByRole('button', { name: 'Change shift' }).click()
  // The first sheet gives way to the shift sheet, so there is only ever one.
  const shift = page.getByRole('dialog', { name: 'Shift for Ren' })
  await shift.getByRole('button', { name: /^Starts/ }).click()
  await page.getByRole('slider', { name: 'Starts' }).focus()
  await page.keyboard.press('PageUp')
  await page.getByRole('button', { name: 'Set time' }).click()
  await shift.getByRole('button', { name: 'Save' }).click()
  await expect(tile(page, 'Ren')).toContainText('7a–2:30p')
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(tile(page, 'Ren')).toContainText('6a–2:30p')
  // Doing something from the sheet closes it.
  await tile(page, 'Ren').click()
  await page
    .getByRole('dialog', { name: 'Ren' })
    .getByRole('button', { name: 'Start timer' })
    .click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(tile(page, 'Ren').locator('.fx-tile__clock')).toBeVisible()
})
test('bigger text makes the tiles easy to read from a few steps away, stays on this device, and a timer buzzes', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const w = window as unknown as { buzzes: number }
    w.buzzes = 0
    Object.defineProperty(navigator, 'vibrate', {
      configurable: true,
      value: () => {
        w.buzzes++
        return true
      },
    })
  })
  await setup(page, 7)
  await page.getByRole('link', { name: /^Floor/ }).click()
  const name = tile(page, 'Ren').locator('.fx-tile__name')
  const size = () => name.evaluate((el) => Number.parseFloat(getComputedStyle(el).fontSize))
  const normal = await size()
  await page.getByRole('button', { name: 'Floor options' }).click()
  await page.getByRole('menuitem', { name: 'Bigger text' }).click()
  await expect.poll(size).toBeGreaterThan(normal)
  await page.reload()
  await expect.poll(size).toBeGreaterThan(normal)
  await page.waitForFunction(() =>
    document.getAnimations().every((a) => a.effect?.getTiming().iterations === Infinity),
  )
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
  // Starting and stopping a timer buzzes where the phone can.
  await tile(page, 'Ren').click()
  await page.getByRole('dialog').getByRole('button', { name: 'Start timer' }).click()
  await tile(page, 'Ren').click()
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { buzzes: number }).buzzes))
    .toBe(2)
  await page.getByRole('button', { name: 'Floor options' }).click()
  await page.getByRole('menuitem', { name: 'Normal text' }).click()
  await expect.poll(size).toBe(normal)
})
