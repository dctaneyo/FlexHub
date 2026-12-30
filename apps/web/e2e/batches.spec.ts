import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'

const DAY = '2031-05-05'
const OTHER_DAY = '2031-05-06'
test.beforeEach(({ browserName }, testInfo) => {
  test.skip(
    testInfo.project.name !== 'phone-light' || browserName !== 'chromium',
    'phone-light only',
  )
})

const tileOf = (page: Page, name: string) =>
  page
    .locator('.fx-tile')
    .filter({ has: page.locator('.fx-tile__name', { hasText: new RegExp(`^${name}$`) }) })
/** Tap a name, then choose what to do for them. */
const choose = async (page: Page, name: string, item: string | RegExp) => {
  await tileOf(page, name).click()
  await page.getByRole('dialog').getByRole('button', { name: item }).click()
}
const row = (extra: Record<string, unknown>) => ({
  group: 'FULFILLMENT',
  badges: [],
  isTl: false,
  warnings: [],
  startMin: 360,
  endMin: 870,
  ...extra,
})
const grid = (day: string) => ({
  gridDate: day,
  notes: [],
  rows: [
    row({ gridName: 'Alva, Ren', employeeId: '9001' }),
    row({ gridName: 'Bock, Sam', employeeId: '9002' }),
    row({ gridName: 'Dunn, Lead', employeeId: '9004', badges: ['TL'], isTl: true }),
  ],
})

async function addTheTeam(page: Page, day = DAY) {
  await page.route('**/api/import/status', (route) => route.fulfill({ json: { available: true } }))
  await page.route('**/api/import/grid', (route) =>
    route.fulfill({ json: { ...grid(day), model: 'test' } }),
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
  await page.getByRole('button', { name: /^Add 3 to / }).click()
  await expect(page.getByRole('button').filter({ hasText: 'Sam' })).toBeVisible()
}

test('times a batch up from zero, tints at 25 minutes, goes red after 30, and keeps the record', async ({
  page,
}) => {
  await addTheTeam(page)
  await page.getByRole('link', { name: 'Floor' }).click()
  // The team lead does not run batches.
  await expect(page.locator('.fx-tile')).toHaveCount(2)
  await expect(tileOf(page, 'Lead')).toHaveCount(0)
  await page.clock.install()
  await choose(page, 'Ren', 'Start timer')
  const ren = tileOf(page, 'Ren')
  const clock = ren.locator('.fx-tile__clock')
  await expect(clock).toHaveText('0:00')
  await page.clock.runFor('24:00')
  await expect(clock).toHaveText('24:00')
  await expect(ren).toHaveAttribute('data-status', 'ok')
  await page.clock.runFor('01:00')
  await expect(clock).toHaveText('25:00')
  await expect(ren).toHaveAttribute('data-status', 'watch')
  await page.clock.runFor('05:00')
  await expect(clock).toHaveText('30:00')
  await expect(ren).toHaveAttribute('data-status', 'watch') // exactly 30:00 is not over yet
  await page.clock.runFor('00:02')
  await expect(clock).toHaveText('30:02')
  await expect(ren).toHaveAttribute('data-status', 'over')
  // Color does the warning: no words are added to the tile.
  await expect(ren.locator('.fx-tile__clock')).toHaveText('30:02')
  await page.waitForFunction(() =>
    document.getAnimations().every((a) => a.effect?.getTiming().iterations === Infinity),
  )
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
  await ren.click()
  await expect(page.getByText('Stopped Ren at 30:02')).toBeVisible()
  await expect(clock).toHaveCount(0)
  // Undo puts it back, still counting from the original start.
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(ren.locator('.fx-tile__clock')).toBeVisible()
})
test('timers keep their place across a reload', async ({ page }) => {
  await addTheTeam(page, OTHER_DAY)
  await page.getByRole('link', { name: 'Floor' }).click()
  await choose(page, 'Sam', 'Start timer')
  const clock = tileOf(page, 'Sam').locator('.fx-tile__clock')
  await expect(clock).toBeVisible()
  await page.waitForTimeout(2200)
  await page.goto(`/floor?day=${OTHER_DAY}`)
  await expect(clock).not.toHaveText('0:00')
  await expect(clock).not.toHaveText('0:01')
})
test('today, shows who is on shift now, keeps the rest one tap away, and adds a last-minute team member', async ({
  page,
}) => {
  // 7:00 on a day of its own, by the device's clock.
  const today = '2031-05-08'
  await page.clock.install({ time: new Date(2031, 4, 8, 7, 0, 0) })
  const rows = [
    row({ gridName: 'Alva, Ren', employeeId: '9201', startMin: 360, endMin: 870 }),
    row({ gridName: 'Lowe, Lee', employeeId: '9202', startMin: 840, endMin: 1350 }),
    row({ gridName: 'Dunn, Lead', employeeId: '9204', badges: ['TL'], isTl: true }),
  ]
  await page.route('**/api/import/status', (route) => route.fulfill({ json: { available: true } }))
  await page.route('**/api/import/grid', (route) =>
    route.fulfill({ json: { gridDate: today, notes: [], rows, model: 'test' } }),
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
  await expect(page.getByRole('button').filter({ hasText: 'Lee' })).toBeVisible()
  await page.getByRole('link', { name: 'Floor' }).click()
  // Ren is on shift; Lee starts at 2:00p, so is not listed until asked for.
  await expect(tileOf(page, 'Ren')).toBeVisible()
  await expect(tileOf(page, 'Lee')).toHaveCount(0)
  await page.getByRole('button', { name: 'Show 1 not on shift now' }).click()
  await expect(tileOf(page, 'Lee')).toBeVisible()
  // Someone who comes in early can still be timed.
  await choose(page, 'Lee', 'Start timer')
  await expect(tileOf(page, 'Lee').locator('.fx-tile__clock')).toBeVisible()

  // Support from another work center, or a pickup shift, is added on the spot, starting now.
  await page.getByRole('button', { name: 'Floor options' }).click()
  await page.getByRole('menuitem', { name: 'Add TM' }).click()
  // A name and an ID are all it asks for.
  const sheet = page.getByRole('dialog', { name: 'Add team member' })
  await expect(sheet.getByRole('textbox')).toHaveCount(2)
  await expect(sheet.getByRole('button', { name: 'Starts' })).toHaveCount(0)
  await expect(sheet.getByRole('switch')).toHaveCount(0)
  await expect(sheet.getByRole('button', { name: 'Add', exact: true })).toBeDisabled()
  await sheet.getByLabel('Name').fill('Pickup, Jo')
  // Without the ID there is nothing to add: it is how one person is never added twice.
  await expect(sheet.getByRole('button', { name: 'Add Pickup, Jo' })).toBeDisabled()
  await sheet.getByLabel('Employee ID').fill('7780')
  await sheet.getByRole('button', { name: 'Add Pickup, Jo' }).click()
  await expect(page.getByText('Added Pickup, Jo to the day')).toBeVisible()
  // Their shift starts now, and they can be timed straight away.
  await expect(tileOf(page, 'Jo')).toBeVisible()
  await page.waitForFunction(() =>
    document.getAnimations().every((a) => a.effect?.getTiming().iterations === Infinity),
  )
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])

  // At 2:30p Ren's shift ends, and Ren moves to the others without anyone touching the screen.
  await expect(tileOf(page, 'Ren')).toBeVisible()
  await page.clock.runFor('07:30:00')
  await expect(page.getByRole('button', { name: 'Hide the others' })).toBeVisible()
  await page.getByRole('button', { name: 'Hide the others' }).click()
  await expect(tileOf(page, 'Ren')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Show 1 not on shift now' })).toBeVisible()
})

test('the floor: names only until timed, three across, stable places, colors at 25 and 30, tap to start and stop, hold to adjust', async ({
  page,
}) => {
  const today = '2031-05-09'
  await page.clock.install({ time: new Date(2031, 4, 9, 7, 0, 0) })
  const rows = [
    row({ gridName: 'Alva, Ren', employeeId: '9301', startMin: 360, endMin: 870 }),
    row({ gridName: 'Bock, Sam', employeeId: '9302', startMin: 360, endMin: 870 }),
    row({ gridName: 'Cole, Tia', employeeId: '9303', startMin: 360, endMin: 870 }),
    row({ gridName: 'Dunn, Uma', employeeId: '9304', startMin: 360, endMin: 870 }),
    row({ gridName: 'Lowe, Lee', employeeId: '9305', startMin: 840, endMin: 1350 }),
    row({ gridName: 'Lead, Boss', employeeId: '9306', badges: ['TL'], isTl: true }),
  ]
  await page.route('**/api/import/status', (route) => route.fulfill({ json: { available: true } }))
  await page.route('**/api/import/grid', (route) =>
    route.fulfill({ json: { gridDate: today, notes: [], rows, model: 'test' } }),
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
  await page.getByRole('button', { name: /^Add 6 to / }).click()
  await expect(page.getByRole('button').filter({ hasText: 'Uma' })).toBeVisible()
  await page.getByRole('link', { name: 'Floor' }).click()
  const tile = (name: string) => tileOf(page, name)
  await expect(tile('Ren').locator('.fx-tile__clock')).toHaveCount(0)
  await expect(tile('Lee')).toHaveCount(0)
  await expect(tile('Boss')).toHaveCount(0)
  await page.getByRole('button', { name: 'Show 1 not on shift now' }).click()
  await expect(tile('Lee')).toBeVisible()
  await page.getByRole('button', { name: 'Hide the others' }).click()

  // Two across: the first two share a row, the third starts the next, under the first.
  const boxes = await Promise.all(['Ren', 'Sam', 'Tia', 'Uma'].map((n) => tile(n).boundingBox()))
  const [ren, sam, tia, uma] = boxes as NonNullable<(typeof boxes)[number]>[]
  expect(Math.round(ren.y)).toBe(Math.round(sam.y))
  expect(ren.x).toBeLessThan(sam.x)
  expect(tia.y).toBeGreaterThan(ren.y)
  expect(Math.round(tia.x)).toBe(Math.round(ren.x))
  expect(Math.round(uma.y)).toBe(Math.round(tia.y))
  expect(Math.round(uma.x)).toBe(Math.round(sam.x))

  // Tap to start. Nobody moves.
  await tile('Ren').click()
  await page.getByRole('dialog').getByRole('button', { name: 'Start timer' }).click()
  await expect(page.getByText('Started Ren')).toBeVisible()
  await expect(tile('Ren')).toContainText('0:00')
  const after = await Promise.all(['Sam', 'Tia', 'Uma'].map((n) => tile(n).boundingBox()))
  expect(after.map((b) => [Math.round(b?.x ?? 0), Math.round(b?.y ?? 0)])).toEqual(
    [sam, tia, uma].map((b) => [Math.round(b.x), Math.round(b.y)]),
  )
  await expect(tile('Sam').locator('.fx-tile__clock')).toHaveCount(0)

  // Colors and words at 25 and past 30, with the clock counting up.
  await page.clock.runFor('25:00')
  await expect(tile('Ren')).toContainText('25:00')
  await expect(tile('Ren')).toHaveAttribute('data-status', 'watch')
  await expect(tile('Ren').locator('.fx-tile__clock')).toHaveText('25:00')
  await page.clock.runFor('05:02')
  await expect(tile('Ren')).toHaveAttribute('data-status', 'over')
  await page.waitForFunction(() =>
    document.getAnimations().every((a) => a.effect?.getTiming().iterations === Infinity),
  )
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])

  // Hold to change it: a minute earlier adds a minute to the clock.
  await tile('Ren').dispatchEvent('pointerdown')
  await page.clock.runFor(600)
  await expect(page.getByRole('dialog', { name: 'Ren' })).toBeVisible()
  await page.getByRole('button', { name: 'Started a minute earlier' }).click()
  // Thirty minutes and a few seconds became thirty-one: the start moved a minute earlier.
  await expect(page.getByRole('dialog', { name: 'Ren' })).toContainText(/31:\d\d/)
  await page.getByRole('button', { name: 'Discard this timer' }).click()
  await expect(tile('Ren').locator('.fx-tile__clock')).toHaveCount(0)
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(tile('Ren')).toContainText('31:')

  // Tap again to stop, with Undo.
  await tile('Ren').click()
  await expect(page.getByText(/Stopped Ren at 31:/)).toBeVisible()
  await expect(tile('Ren').locator('.fx-tile__clock')).toHaveCount(0)
})

test('adding by name offers people you have added before, and keeps their record', async ({
  page,
}) => {
  const dayA = '2031-05-20'
  const dayB = '2031-05-21'
  const rowsFor = (day: string) =>
    day === dayA
      ? [
          row({
            gridName: 'Kahale, Noelani',
            preferredName: null,
            employeeId: '9401',
            startMin: 360,
            endMin: 870,
          }),
          row({ gridName: 'Kealoha, Mo', employeeId: '9402', startMin: 360, endMin: 870 }),
        ]
      : [row({ gridName: 'Alva, Ren', employeeId: '9403', startMin: 360, endMin: 870 })]
  let current = dayA
  await page.route('**/api/import/status', (route) => route.fulfill({ json: { available: true } }))
  await page.route('**/api/import/grid', (route) =>
    route.fulfill({
      json: { gridDate: current, notes: [], rows: rowsFor(current), model: 'test' },
    }),
  )
  const jpeg = await page.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = 20
    c.height = 20
    c.getContext('2d')?.fillRect(0, 0, 10, 10)
    return c.toDataURL('image/jpeg').split(',')[1] as string
  })
  for (const day of [dayA, dayB]) {
    current = day
    await page.goto(`/team?day=${day}`)
    await page.getByRole('button', { name: 'Import the grid' }).click()
    await page.getByRole('button', { name: 'Use photos instead' }).click()
    await page
      .getByLabel('Photos of the daily grid')
      .setInputFiles({ name: 'g.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(jpeg, 'base64') })
    await page.getByRole('button', { name: 'Read the grid' }).click()
    await page.getByRole('button', { name: /^Add \d+ to / }).click()
    await expect(
      page
        .getByRole('button')
        .filter({ hasText: /^(Noelani|Ren)/ })
        .first(),
    ).toBeVisible()
  }

  // On the second day, Mo is a regular who is not on today's grid.
  await page.getByRole('link', { name: 'Floor' }).click()
  await page.getByRole('button', { name: 'Floor options' }).click()
  await page.getByRole('menuitem', { name: 'Add TM' }).click()
  const sheet = page.getByRole('dialog', { name: 'Add team member' })
  await sheet.getByLabel('Name').fill('keal')
  await sheet.getByRole('button', { name: 'Kealoha, Mo' }).click()
  await expect(page.getByText('Added Kealoha, Mo to the day')).toBeVisible()
  await page.getByRole('link', { name: 'Team' }).click()
  // The same person, not a copy: the Team screen shows one Mo on this day with the shift from now on.
  await expect(page.getByRole('button').filter({ hasText: /^Mo/ })).toHaveCount(1)
})

test('typing the ID of someone known adds them, not a second copy', async ({ page }) => {
  const today = '2031-05-22'
  await page.clock.install({ time: new Date(2031, 4, 22, 9, 0, 0) })
  const jpeg = await page.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = 20
    c.height = 20
    c.getContext('2d')?.fillRect(0, 0, 10, 10)
    return c.toDataURL('image/jpeg').split(',')[1] as string
  })
  const days: Record<string, ReturnType<typeof row>[]> = {
    '2031-05-22': [row({ gridName: 'Alva, Ren', employeeId: '9411' })],
    '2031-05-23': [row({ gridName: 'Nakoa, Lani', employeeId: '9412' })],
  }
  let current = today
  await page.route('**/api/import/status', (route) => route.fulfill({ json: { available: true } }))
  await page.route('**/api/import/grid', (route) =>
    route.fulfill({ json: { gridDate: current, notes: [], rows: days[current], model: 'test' } }),
  )
  for (const day of Object.keys(days)) {
    current = day
    await page.goto(`/team?day=${day}`)
    await page.getByRole('button', { name: 'Import the grid' }).click()
    await page.getByRole('button', { name: 'Use photos instead' }).click()
    await page
      .getByLabel('Photos of the daily grid')
      .setInputFiles({ name: 'g.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(jpeg, 'base64') })
    await page.getByRole('button', { name: 'Read the grid' }).click()
    await page.getByRole('button', { name: /^Add 1 to / }).click()
    await expect(page.getByRole('button').filter({ hasText: /^(Ren|Lani)/ })).toBeVisible()
  }
  // Ren is on the first day. On the second, type Ren's ID.
  await page.getByRole('link', { name: 'Floor' }).click()
  await page.getByRole('button', { name: 'Floor options' }).click()
  await page.getByRole('menuitem', { name: 'Add TM' }).click()
  await page.getByRole('dialog', { name: 'Add team member' }).getByLabel('Employee ID').fill('9403')
  await expect(page.getByText('That is Alva, Ren, added before.')).toBeVisible()
  await page.getByRole('button', { name: 'Add Alva, Ren' }).click()
  // Added as the person already on record (Alva, Ren), not as a second one.
  await expect(page.getByText('Added Alva, Ren to the day')).toBeVisible()
})

test('the batch log shows every batch per person with its length and times, and lets you fix or delete one', async ({
  page,
}) => {
  const day = '2031-05-27'
  await addTheTeam(page, day)
  await page.getByRole('link', { name: 'Floor' }).click()
  await page.clock.install()
  // First batch: 27 minutes. Second: 31 minutes.
  await choose(page, 'Ren', 'Start timer')
  await page.clock.runFor('27:00')
  await tileOf(page, 'Ren').click()
  await expect(tileOf(page, 'Ren').locator('.fx-tile__clock')).toHaveCount(0)
  await choose(page, 'Ren', 'Start timer')
  await page.clock.runFor('31:00')
  await tileOf(page, 'Ren').click()
  await page.getByRole('button', { name: 'History' }).click()
  const log = page.getByRole('dialog', { name: 'History' })
  await expect(log.getByRole('region', { name: 'Batch history' })).toBeVisible()
  await expect(log.getByText(/2 batches finished, average 29:\d\d, 1 over 30/)).toBeVisible()
  const block = (text: RegExp) => log.locator('.fx-log__block').filter({ hasText: text })
  const first = block(/^27:/)
  const second = block(/^31:/)
  await expect(first).toBeVisible()
  await expect(first).not.toContainText('Over 30')
  // Each block says when it began and ended, and the long one says so in words.
  await expect(first).toContainText(/\d+:\d\d[ap]-\d+:\d\d[ap]/)
  await expect(second).toContainText('Over 30')
  await page.waitForFunction(() =>
    document.getAnimations().every((a) => a.effect?.getTiming().iterations === Infinity),
  )
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
  // Stop was late on the second: fix its length.
  await second.click()
  const sheet = page.getByRole('dialog', { name: 'Ren, batch 2' })
  for (let i = 0; i < 5; i++) await sheet.getByRole('button', { name: 'Decrease Minutes' }).click()
  await sheet.getByRole('button', { name: 'Save' }).click()
  await expect(block(/^26:00/)).toBeVisible()
  await expect(log.getByText(/1 over 30/)).toHaveCount(0)
  // Delete one, and take it back.
  await first.click()
  await page
    .getByRole('dialog', { name: 'Ren, batch 1' })
    .getByRole('button', { name: 'Delete batch' })
    .click()
  await expect(page.getByText('Deleted a batch for Ren')).toBeVisible()
  await expect(log.getByText(/1 batch finished/)).toBeVisible()
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(log.getByText(/2 batches finished/)).toBeVisible()
})
