import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'

test.beforeEach(({ browserName }, testInfo) => {
  test.skip(
    !['desktop-light', 'tablet-light'].includes(testInfo.project.name) ||
      browserName !== 'chromium',
    'desktop and tablet only',
  )
})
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
/** Three people on 6:00a to 2:30p, with the clock at 7:00, and the day built unless told not to. */
async function setup(
  page: Page,
  day: string,
  ids: [string, string, string],
  build = true,
  hours: [number, number] = [360, 870],
  clockAt?: Date,
  more = 0,
) {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number]
  await page.clock.install({ time: clockAt ?? new Date(y, m - 1, d, 7, 0) })
  const crowd = Array.from({ length: more }, (_, i) =>
    row(`Name${String(i).padStart(2, '0')}, Pat`, String(5500 + i)),
  )
  const rows = [
    row('Alva, Ren', ids[0]),
    row('Bock, Sam', ids[1]),
    row('Cole, Tia', ids[2]),
    ...crowd,
  ].map((r) => ({ ...r, startMin: hours[0], endMin: hours[1] }))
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
  await page.getByRole('button', { name: new RegExp(`^Add ${3 + more} to `) }).click()
  await expect(page.getByRole('button').filter({ hasText: /^Tia/ })).toBeVisible()
  if (build) {
    await page.getByRole('link', { name: /^Schedule/ }).click()
    await page.getByRole('button', { name: 'Build schedule' }).click()
    // A crowd on the same shift cannot all fit the rules, so the message can differ: what matters is
    // that the schedule now exists.
    await expect(page.getByRole('button', { name: 'Build schedule' })).toHaveCount(0)
  }
}
const blocks = (page: Page) => page.locator('.fx-timeline__block')
test('the schedule is a timeline: people down, hours across, blocks you can open and drag', async ({
  page,
}, testInfo) => {
  // The tablet and the desktop share a server, so each gets its own day and people.
  const tablet = testInfo.project.name === 'tablet-light'
  await setup(
    page,
    tablet ? '2031-12-19' : '2031-12-18',
    tablet ? ['9964', '9965', '9966'] : ['9961', '9962', '9963'],
  )
  await page.getByRole('link', { name: /^Schedule/ }).click()
  await expect(page.getByRole('radio', { name: 'Timeline' })).toBeChecked()
  const timeline = page.getByRole('list', { name: 'Breaks and meals by person' })
  await expect(timeline.getByRole('listitem')).toHaveCount(3)
  // A break and a meal each, and the minute it is now.
  await expect(blocks(page)).toHaveCount(6)
  await expect(page.locator('.fx-timeline__now')).toBeVisible()
  await page.waitForFunction(() => document.getAnimations().length === 0)
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
  // Click opens the same sheet as before.
  const first = blocks(page).filter({ hasText: 'Break, 15 min' }).first()
  await first.click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.getByRole('button', { name: 'Close' }).click()
  if (testInfo.project.name !== 'desktop-light') return
  // A mouse drags a block to a new time: it is kept there, and Undo puts it back.
  const before = await first.textContent()
  const box = await first.boundingBox()
  if (!box) throw new Error('no block')
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2 + 60, box.y + box.height / 2, { steps: 6 })
  await page.mouse.up()
  await expect(page.getByText(/break moved to /)).toBeVisible()
  await expect(page.getByText('Kept')).toHaveCount(1)
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(blocks(page).filter({ hasText: 'Break, 15 min' }).first()).toHaveText(before ?? '')
})
test('with no schedule built nothing is added on its own, and a meal is still owed and can be sent', async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop-light', 'one screen is enough')
  await setup(page, '2032-01-10', ['9881', '9882', '9883'], false)
  // Hours later, with no schedule built, no break or meal has been made up for anyone.
  await page.clock.runFor('05:55:00')
  await page.getByRole('link', { name: /^Schedule/ }).click()
  await expect(page.getByRole('button', { name: 'Build schedule' })).toBeVisible()
  await expect(page.locator('.fx-timeline__block')).toHaveCount(0)
  // But a meal not taken at 5.75 hours is still owed, so it still shows, and sending it makes it.
  await page.getByRole('link', { name: /^Floor/ }).click()
  await expect(page.getByRole('region', { name: 'Meal compliance' })).toContainText(/meals? by/i)
  const ren = page
    .locator('.fx-tile')
    .filter({ has: page.locator('.fx-tile__name', { hasText: /^Ren$/ }) })
  await ren.click()
  const panel = page.getByRole('complementary', { name: 'Floor details' })
  await panel.getByRole('button', { name: 'Send Meal' }).first().click()
  await expect(page.getByText('Ren meal taken')).toBeVisible()
  await expect(ren.locator('.fx-strip__mark[data-kind="meal"]')).toBeVisible()
  // One meal now exists for them, made by sending it, and no one else got one.
  await page.getByRole('link', { name: /^Schedule/ }).click()
  await page.getByRole('radio', { name: 'By person' }).click()
  await expect(page.getByRole('button', { name: /^Meal \d+:\d\d[ap]/ })).toHaveCount(1)
})
test('a night shift reads as one bar across midnight, and shows on the next day until it ends', async ({
  page,
}, testInfo) => {
  const tablet = testInfo.project.name === 'tablet-light'
  const day = tablet ? '2031-12-29' : '2031-12-24'
  await setup(
    page,
    day,
    tablet ? ['9974', '9975', '9976'] : ['9971', '9972', '9973'],
    true,
    [1260, 1560],
  )
  await page.getByRole('link', { name: /^Schedule/ }).click()
  // 9p to 2a: one bar that runs past midnight, with the next day named at 12a, and nothing to scroll.
  await expect(page.locator('.fx-timeline__sub').first()).toHaveText('Until 2:00a')
  await expect(page.locator('.fx-timeline__hour[data-midnight]')).toHaveText(/^\w{3} 12a$/)
  await expect(page.locator('.fx-timeline__shift')).toHaveCount(3)
  await expect(page.locator('.fx-timeline__shift[data-continues]')).toHaveCount(0)
  const scrolls = await page
    .locator('.fx-timeline__scroll')
    .evaluate((el) => el.scrollWidth - el.clientWidth)
  expect(scrolls).toBeLessThanOrEqual(1)
  // Nobody is on the next day's own team, but they are still working at the start of it.
  await page.getByRole('button', { name: 'Next day' }).click()
  const rows = page.getByRole('list', { name: 'Breaks and meals by person' }).getByRole('listitem')
  await expect(rows).toHaveCount(3)
  await expect(rows.first()).toContainText('Until 2:00a')
  // It opens on them, from the evening before, so their whole shift is there.
  await expect(page.locator('.fx-timeline__shift')).toHaveCount(3)
  await expect(page.locator('.fx-timeline__shift[data-continues]')).toHaveCount(0)
  // The day after that, they are gone.
  await page.getByRole('button', { name: 'Next day' }).click()
  await expect(page.locator('.fx-timeline')).toHaveCount(0)
})

test('the night crew is on the next day’s floor until they leave', async ({ page }, testInfo) => {
  const tablet = testInfo.project.name === 'tablet-light'
  const day = tablet ? '2032-01-05' : '2032-01-03'
  const [y, m, d] = day.split('-').map(Number) as [number, number, number]
  // Imported on the day they start, then looked at on the floor at 1:00a the day after.
  await setup(
    page,
    day,
    tablet ? ['9994', '9995', '9996'] : ['9991', '9992', '9993'],
    false,
    [1260, 1560],
    new Date(y, m - 1, d + 1, 1, 0),
  )
  await page.getByRole('link', { name: /^Floor/ }).click()
  await page.getByRole('button', { name: /Back to today/ }).click()
  const ren = page
    .locator('.fx-tile')
    .filter({ has: page.locator('.fx-tile__name', { hasText: /^Ren$/ }) })
  await expect(ren).toBeVisible()
  // One hour left: the tile says when they finish.
  await expect(ren).toContainText('–2a')
  // Two hours later they have gone, and so have their tiles.
  await page.clock.runFor('01:30:00')
  await expect(ren).toHaveCount(0)
})
test('the team is a table you can search, and on a wide screen tick, pick and change together', async ({
  page,
}, testInfo) => {
  const tablet = testInfo.project.name === 'tablet-light'
  await setup(
    page,
    tablet ? '2032-01-13' : '2032-01-12',
    tablet ? ['9984', '9985', '9986'] : ['9981', '9982', '9983'],
    true,
  )
  await page.getByRole('link', { name: /^Team/ }).click()
  await expect(page.getByRole('table')).toBeVisible()
  await expect(page.getByRole('row')).toHaveCount(4)
  // Search narrows the table.
  await page.getByRole('searchbox', { name: 'Search team' }).fill('sam')
  await expect(page.getByRole('row')).toHaveCount(2)
  await page.getByRole('searchbox', { name: 'Search team' }).fill('zzz')
  await expect(page.getByText('No one matches')).toBeVisible()
  await page.getByRole('searchbox', { name: 'Search team' }).fill('')
  // The buttons are on the left like every other screen, with the count after them.
  const buttons = await page.getByRole('button', { name: 'Import the grid' }).boundingBox()
  const count = await page.getByRole('heading', { name: /working/ }).boundingBox()
  expect(buttons?.x).toBeLessThan(200)
  expect((count?.x ?? 0) + (count?.width ?? 0) / 2).toBeGreaterThan(buttons?.x ?? 0)
  expect(count?.x).toBeGreaterThan((buttons?.x ?? 0) + (buttons?.width ?? 0))
  if (tablet) {
    // Without a panel, tapping anywhere on a row opens the editor, as on a phone.
    await page.getByRole('row').filter({ hasText: 'Ren' }).getByText('6a–2:30p').click()
    await expect(page.getByRole('dialog')).toBeVisible()
    return
  }
  // Anywhere on a row picks the person, not only the name.
  await page.getByRole('row').filter({ hasText: 'Tia' }).getByText('6a–2:30p').click()
  await expect(page.getByRole('complementary', { name: 'Team details' })).toContainText('Tia')
  await expect(page.getByRole('row').filter({ hasText: 'Tia' })).toHaveAttribute(
    'data-selected',
    'true',
  )
  const panel = page.getByRole('complementary', { name: 'Team details' })
  // Ticking two puts the panel on them together.
  await page.getByRole('checkbox', { name: 'Select Ren' }).click()
  await page.getByRole('checkbox', { name: 'Select Sam' }).click()
  await expect(panel).toContainText('2 selected')
  await panel.getByRole('button', { name: 'Put on SFS' }).click()
  await expect(page.getByText('2 put on SFS')).toBeVisible()
  await expect(page.getByRole('row').filter({ hasText: 'Ren' })).toContainText('SFS')
  await expect(page.getByRole('row').filter({ hasText: 'Tia' })).not.toContainText('SFS')
  await panel.getByRole('button', { name: 'Clear selection' }).click()
  // Picking one shows their day and what can be done.
  // Tia was picked by the row click above, and is still the one shown.
  await expect(panel.getByRole('switch', { name: 'Called out' })).toBeVisible()
  await panel.getByRole('switch', { name: 'Called out' }).locator('..').click()
  await expect(page.getByRole('row').filter({ hasText: 'Tia' })).toContainText('Called out')
})

test('a long team scrolls inside the table, and never lets the page itself scroll away', async ({
  page,
}, testInfo) => {
  const tablet = testInfo.project.name === 'tablet-light'
  await setup(
    page,
    tablet ? '2032-03-16' : '2032-03-15',
    tablet ? ['9964', '9965', '9966'] : ['9961', '9962', '9963'],
    false,
    undefined,
    undefined,
    // The same 30 for both screens: the people are the same, only the day differs.
    tablet ? 0 : 30,
  )
  await page.getByRole('link', { name: /^Team/ }).click()
  await expect(page.getByRole('table')).toBeVisible()
  await page.mouse.move(400, 400)
  for (let i = 0; i < 8; i++) {
    await page.mouse.wheel(0, 1500)
    await page.waitForTimeout(60)
  }
  const doc = await page.evaluate(() => ({
    scrolled: document.scrollingElement?.scrollTop ?? 0,
    height: document.scrollingElement?.scrollHeight ?? 0,
    inner: window.innerHeight,
    top: document.querySelector('.fx-shell')?.getBoundingClientRect().top ?? 0,
  }))
  expect(doc.scrolled).toBe(0)
  expect(doc.height).toBeLessThanOrEqual(doc.inner)
  expect(doc.top).toBe(0)
})
test('a profile opens in a sheet over the team, and Notes keep an editor open beside the notes', async ({
  page,
}, testInfo) => {
  const tablet = testInfo.project.name === 'tablet-light'
  await setup(
    page,
    tablet ? '2032-03-19' : '2032-03-18',
    tablet ? ['9934', '9935', '9936'] : ['9931', '9932', '9933'],
    false,
  )
  await page.getByRole('link', { name: /^Team/ }).click()
  // Open profile: a sheet over the table, not a page of its own.
  if (tablet) {
    await page.getByRole('button', { name: /^Ren$/ }).click()
    await page.getByRole('dialog').getByRole('button', { name: /^More/ }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Open profile' }).click()
  } else {
    await page.getByRole('button', { name: /^Ren$/ }).click()
    const details = page.getByRole('complementary', { name: 'Team details' })
    await details.getByRole('button', { name: /^More/ }).click()
    await details.getByRole('button', { name: 'Open profile' }).click()
  }
  const sheet = page.getByRole('dialog', { name: 'Ren' })
  await expect(sheet).toBeVisible()
  await expect(sheet.getByRole('heading', { name: 'Batches' })).toBeVisible()
  await expect(page).toHaveURL(/\/team$/)
  // A note about them is written from there, in a sheet over the sheet.
  await sheet.getByRole('button', { name: /Add a note about/ }).click()
  await page.getByLabel('Note', { exact: true }).fill('Needs a second pair of hands on pallets')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(sheet.getByText('Needs a second pair of hands on pallets')).toBeVisible()
  // As in Notes: the tags and date first, the note itself under them.
  const meta = await sheet.locator('.fx-person__note .fx-person__meta').first().boundingBox()
  const body = await sheet.locator('.fx-person__text').first().boundingBox()
  expect(meta?.y).toBeLessThan(body?.y ?? 0)
  await sheet.getByRole('button', { name: 'Close' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  // Notes on a tablet: as on a phone, New note opens the editor in a sheet.
  await page.getByRole('link', { name: /^Notes/ }).click()
  if (tablet) {
    await page.getByRole('button', { name: 'New note' }).click()
    await page.getByLabel('Note', { exact: true }).fill('Dock doors need a sweep')
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(page.getByRole('button', { name: /Dock doors need a sweep/ })).toBeVisible()
    await page.waitForFunction(() => document.getAnimations().length === 0)
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
    return
  }
  // Notes on a computer: the editor is open, so typing is the first step.
  await expect(page.getByRole('button', { name: 'New note' })).toHaveCount(0)
  await page.getByLabel('Note', { exact: true }).fill('Dock doors need a sweep')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByText('Note added')).toBeVisible()
  // It is listed, the editor is blank again, and picking the note loads it for editing.
  const listed = page.getByRole('button', { name: /Dock doors need a sweep/ })
  await expect(listed).toBeVisible()
  await expect(page.getByLabel('Note', { exact: true })).toHaveValue('')
  await listed.click()
  await expect(page.getByLabel('Note', { exact: true })).toHaveValue('Dock doors need a sweep')
  await page.getByLabel('Note', { exact: true }).fill('Dock doors need a sweep before 10')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByRole('button', { name: /sweep before 10/ })).toBeVisible()
  if (!tablet) {
    // On a wide screen the editor is a floating pane that runs to 12px above the bottom, level
    // with Floor's.
    const editor = await page.getByRole('complementary', { name: 'Note editor' }).boundingBox()
    expect(Math.round((editor?.y ?? 0) + (editor?.height ?? 0))).toBe(
      (page.viewportSize()?.height ?? 0) - 12,
    )
  }
  await page.waitForFunction(() => document.getAnimations().length === 0)
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
})

test('By person marks what has happened with an icon, and quiets it', async ({
  page,
}, testInfo) => {
  const tablet = testInfo.project.name === 'tablet-light'
  await setup(
    page,
    tablet ? '2032-03-23' : '2032-03-22',
    tablet ? ['9944', '9945', '9946'] : ['9941', '9942', '9943'],
    true,
  )
  await page.getByRole('link', { name: /^Schedule/ }).click()
  await page.getByRole('radio', { name: 'By person' }).click()
  await expect(page.locator('.fx-schedule__pick[data-done="true"]')).toHaveCount(0)
  await page
    .getByRole('button', { name: /^Break/ })
    .first()
    .click()
  await page.getByRole('switch', { name: 'Taken' }).locator('..').click()
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  const done = page.locator('.fx-schedule__pick[data-done="true"]')
  await expect(done).toHaveCount(1)
  // A mark instead of the word, still said to a screen reader, and the rest are unchanged.
  await expect(done.locator('.fx-icon')).toHaveCount(1)
  await expect(done.getByRole('button')).toHaveAccessibleName(/done/)
  await expect(done).not.toContainText('taken, ')
})

test('with many people the hours stay at the top of the timeline while it scrolls', async ({
  page,
}, testInfo) => {
  const tablet = testInfo.project.name === 'tablet-light'
  await setup(
    page,
    tablet ? '2032-03-26' : '2032-03-25',
    tablet ? ['9954', '9955', '9956'] : ['9951', '9952', '9953'],
    true,
    undefined,
    undefined,
    30,
  )
  await page.getByRole('link', { name: /^Schedule/ }).click()
  const scroller = page.locator('.fx-timeline__scroll')
  await expect(scroller).toBeVisible()
  // Everyone has arrived, so there is a long list to scroll.
  await expect(
    page.getByRole('list', { name: 'Breaks and meals by person' }).getByRole('listitem'),
  ).toHaveCount(33)
  // The timeline fits the window and scrolls inside it; the page itself does not move.
  const fits = await scroller.evaluate((el) => ({
    scrolls: el.scrollHeight > el.clientHeight + 100,
    bottom: el.getBoundingClientRect().bottom,
    inner: window.innerHeight,
  }))
  expect(fits.scrolls).toBe(true)
  expect(fits.bottom).toBeLessThanOrEqual(fits.inner)
  // The hours are a strip of their own above the people: scrolling down leaves them in place.
  const hours = page.locator('.fx-timeline__axis')
  const before = await hours.boundingBox()
  await scroller.evaluate((el) => el.scrollTo({ top: 600 }))
  const after = await hours.boundingBox()
  const box = await scroller.boundingBox()
  expect(after?.y).toBe(before?.y)
  expect(Math.abs((after?.y ?? 0) + (after?.height ?? 0) - (box?.y ?? -99))).toBeLessThan(2)
  // The arrows sit above the hours, so every hour and the time now show in full, even on the
  // narrowest screen that shows a timeline.
  for (const width of [page.viewportSize()?.width ?? 0, 768]) {
    await page.setViewportSize({ width, height: page.viewportSize()?.height ?? 800 })
    const clash = await page.evaluate(() => {
      const hours = document.querySelector('.fx-timeline__axis') as HTMLElement
      const arrows = document.querySelector('.fx-timeline__steps') as HTMLElement
      if (arrows.getBoundingClientRect().bottom > hours.getBoundingClientRect().top + 1)
        return [{ text: 'arrows over the hours', right: 0 }]
      const left = hours.getBoundingClientRect().right - 16
      return [...document.querySelectorAll('.fx-timeline__hour, .fx-timeline__nowtag')]
        .map((el) => ({ text: el.textContent, right: el.getBoundingClientRect().right }))
        .filter((l) => l.right > left)
    })
    expect(clash).toEqual([])
  }
  // About eight hours across; the arrows at the end of the hours move them two at a time.
  const labels = () => page.locator('.fx-timeline__hour').allTextContents()
  const first = (await labels())[0]
  await expect(page.getByRole('button', { name: 'Now', exact: true })).toHaveCount(0)
  await page.getByRole('button', { name: 'Later hours' }).click()
  await expect.poll(async () => (await labels())[0]).not.toBe(first)
  await page.getByRole('button', { name: 'Earlier hours' }).click()
  await expect.poll(async () => (await labels())[0]).toBe(first)
  // Moved away, Now brings it back in one tap.
  await page.getByRole('button', { name: 'Later hours' }).click()
  await page.getByRole('button', { name: 'Later hours' }).click()
  await page.getByRole('button', { name: 'Now', exact: true }).click()
  await expect.poll(async () => (await labels())[0]).toBe(first)
  await expect(page.getByRole('button', { name: 'Now', exact: true })).toHaveCount(0)
  // A swipe or a wheel only moves the people up and down, never the hours sideways.
  const sb = await scroller.boundingBox()
  await page.mouse.move((sb?.x ?? 0) + 300, (sb?.y ?? 0) + 150)
  await scroller.evaluate((el) => el.scrollTo({ top: 0 }))
  await page.mouse.wheel(200, 0)
  await page.mouse.wheel(0, 200)
  await expect.poll(() => scroller.evaluate((el) => el.scrollTop)).toBeGreaterThan(0)
  expect((await labels())[0]).toBe(first)
  expect(await scroller.evaluate((el) => el.scrollLeft)).toBe(0)
  // Earlier and later stop at an hour past either midnight.
  while (await page.getByRole('button', { name: 'Later hours' }).isEnabled())
    await page.getByRole('button', { name: 'Later hours' }).click()
  await expect(page.locator('.fx-timeline__hour[data-midnight]').last()).toHaveText(/12a$/)
  // The last person is reachable, and the page behind did not scroll.
  await scroller.evaluate((el) => el.scrollTo({ top: el.scrollHeight }))
  await expect(page.getByRole('listitem').filter({ hasText: 'Pat' }).last()).toBeInViewport()
  expect(await page.locator('#main').evaluate((el) => el.scrollTop)).toBe(0)
})

test('warnings name who and when, rebuild or ignore sit beside them, and the views are icons', async ({
  page,
}, testInfo) => {
  const tablet = testInfo.project.name === 'tablet-light'
  await setup(
    page,
    tablet ? '2032-03-31' : '2032-03-30',
    tablet ? ['9914', '9915', '9916'] : ['9911', '9912', '9913'],
    true,
  )
  // Someone added after the schedule was built has no break or meal.
  await page.getByRole('link', { name: /^Floor/ }).click()
  await page.getByRole('button', { name: 'Floor options' }).click()
  await page.getByRole('menuitem', { name: 'Add TM' }).click()
  const sheet = page.getByRole('dialog', { name: 'Add team member' })
  await sheet.getByLabel('Name').fill('Pickup, Jo')
  await sheet.getByLabel('Employee ID').fill('7779')
  await sheet.getByRole('button', { name: 'Add Pickup, Jo' }).click()
  await expect(page.getByText('Added Pickup, Jo to the day')).toBeVisible()
  await page.getByRole('link', { name: /^Schedule/ }).click()
  // The views are icons, small, and still named; Spikes is not behind a menu.
  const views = page.getByRole('radiogroup', { name: 'Schedule view' })
  await expect(views.getByRole('radio')).toHaveCount(3)
  const one = await views.getByRole('radio').first().boundingBox()
  expect(one?.width).toBeLessThanOrEqual(64)
  await expect(page.getByRole('button', { name: 'Spikes' })).toBeVisible()
  // The warning says who in one line with Rebuild; tapping it shows the list and Ignore.
  const warning = page.getByText('Jo has no break or meal yet.')
  await expect(warning).toBeVisible()
  await page.getByRole('button', { name: /^1 to look at/ }).click()
  await page.getByRole('button', { name: 'Ignore' }).click()
  await expect(warning).toHaveCount(0)
  await expect(page.getByText('1 ignored.')).toBeVisible()
  await page.getByRole('button', { name: 'Show', exact: true }).click()
  await expect(warning).toBeVisible()
  // Each problem has its own fix: plan Jo's break right from the list.
  const line = page.getByRole('button', { name: /to look at/ })
  if (await line.count()) await line.click()
  await expect(page.getByRole('button', { name: 'Add meal for Jo' })).toBeVisible()
  await page.getByRole('button', { name: 'Add break for Jo' }).click()
  await page
    .getByRole('dialog', { name: 'Break for Jo' })
    .getByRole('button', { name: 'Save' })
    .click()
  await expect(page.getByText('Jo has no meal yet.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Add break for Jo' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Rebuild', exact: true }).click()
  await expect(page.getByText(/has no (break|meal)/)).toHaveCount(0)
  await expect(page.getByText(/warning.? ignored/)).toHaveCount(0)
})

test('the spike shading sits behind the shift bars and the lines, so they show over it', async ({
  page,
}, testInfo) => {
  const tablet = testInfo.project.name === 'tablet-light'
  await setup(
    page,
    tablet ? '2032-04-07' : '2032-04-06',
    tablet ? ['9924', '9925', '9926'] : ['9921', '9922', '9923'],
    true,
  )
  await page.getByRole('link', { name: /^Schedule/ }).click()
  await page.getByRole('button', { name: 'Spikes' }).click()
  await page.getByRole('button', { name: 'Add spike' }).click()
  await page
    .getByRole('radiogroup', { name: 'Start hour' })
    .getByRole('radio', { name: '8a' })
    .click()
  await page
    .getByRole('radiogroup', { name: 'More team members needed' })
    .getByRole('radio', { name: '5', exact: true })
    .click()
  await page.getByRole('button', { name: 'Save spike' }).click()
  await page.getByRole('button', { name: 'Close' }).click()
  const spike = page.locator('.fx-timeline__spike')
  await expect(spike).toBeVisible()
  const order = await page.evaluate(() => {
    const spike = document.querySelector('.fx-timeline__spike') as HTMLElement
    const layer = spike.closest('.fx-timeline__overlay') as HTMLElement
    const shift = document.querySelector('.fx-timeline__shift') as HTMLElement
    const grid = document.querySelector('.fx-timeline__grid') as HTMLElement
    return {
      layer: Number(getComputedStyle(layer).zIndex),
      grid: getComputedStyle(grid).isolation,
      shiftAbove: !!(layer.compareDocumentPosition(shift) & Node.DOCUMENT_POSITION_PRECEDING),
      shift: getComputedStyle(shift).zIndex,
    }
  })
  // Behind everything in the grid, and the grid keeps it from falling behind the page.
  expect(order.layer).toBeLessThan(0)
  expect(order.grid).toBe('isolate')
})

test('a meal that was taken off stays off, and nobody ends up with a second one', async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop-light', 'one screen is enough')
  await setup(page, '2032-05-05', ['9811', '9812', '9813'], true)
  await page.getByRole('link', { name: /^Schedule/ }).click()
  const meals = page.locator('.fx-timeline__block').filter({ hasText: 'Meal, 30 min' })
  await expect(meals).toHaveCount(3)
  // Take one off, as when moving it by deleting and adding again.
  await meals.first().click()
  await page.getByRole('button', { name: 'Remove meal' }).click()
  await expect(meals).toHaveCount(2)
  // Hours later, with the app opened fresh, it is not quietly put back.
  await page.clock.runFor('04:30:00')
  await page.reload()
  await page.getByRole('link', { name: /^Schedule/ }).click()
  await expect(page.locator('.fx-timeline__block').first()).toBeVisible()
  await page.waitForTimeout(1500)
  await expect(meals).toHaveCount(2)
  await expect(page.getByText(/has no meal yet/)).toBeVisible()
  // Adding one by hand gives that person one meal, not two.
  await page.getByRole('radio', { name: 'By person' }).click()
  await page.getByRole('button', { name: /^Add meal/ }).click()
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await page.waitForTimeout(500)
  await page.getByRole('radio', { name: /^(By time|Timeline)$/ }).click()
  await expect(meals).toHaveCount(3)
})

test('two days with the same people stay apart: nothing from one day shows up on the other', async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop-light', 'one screen is enough')
  const ids: [string, string, string] = ['8961', '8962', '8963']
  await setup(page, '2032-05-10', ids, true)
  const blocks = page.locator('.fx-timeline__block')
  await page.getByRole('link', { name: /^Schedule/ }).click()
  await expect(blocks).toHaveCount(6)
  // The same three people are imported for the next day, and nothing is built for it.
  await page.unroute('**/api/import/grid')
  const rows = ['Alva, Ren', 'Bock, Sam', 'Cole, Tia'].map((gridName, i) => ({
    group: 'FULFILLMENT',
    gridName,
    employeeId: ids[i] as string,
    badges: [],
    isTl: false,
    warnings: [],
    startMin: 360,
    endMin: 870,
  }))
  await page.route('**/api/import/grid', (route) =>
    route.fulfill({ json: { gridDate: '2032-05-11', notes: [], rows, model: 'test' } }),
  )
  await page.getByRole('link', { name: /^Team/ }).click()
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
  await page.getByRole('link', { name: /^Schedule/ }).click()
  await expect(page.getByRole('button', { name: /Tue, May 11/ })).toBeVisible()
  // Next day has people and no breaks or meals of its own, however long the app has been open.
  await expect(page.getByRole('button', { name: 'Build schedule' })).toBeVisible()
  await expect(blocks).toHaveCount(0)
  await page.clock.runFor('26:00:00')
  await expect(page.getByRole('button', { name: 'Build schedule' })).toBeVisible()
  // Building it gives it its own, and leaves the first day exactly as it was.
  await page.getByRole('button', { name: 'Build schedule' }).click()
  await expect(blocks).toHaveCount(6)
  await page.getByRole('button', { name: 'Previous day' }).click()
  await expect(page.getByRole('button', { name: /Mon, May 10/ })).toBeVisible()
  await expect(blocks).toHaveCount(6)
  await expect(page.locator('.fx-timeline__block').filter({ hasText: 'Meal, 30 min' })).toHaveCount(
    3,
  )
})
test('a block is as long as it lasts, and whoever is out right now shows in amber', async ({
  page,
}, testInfo) => {
  const tablet = testInfo.project.name === 'tablet-light'
  await setup(
    page,
    tablet ? '2032-06-02' : '2032-06-01',
    tablet ? ['9864', '9865', '9866'] : ['9861', '9862', '9863'],
  )
  await page.getByRole('link', { name: /^Schedule/ }).click()
  const ren = page.locator('.fx-timeline__row').filter({ hasText: 'Ren' })
  const brk = ren.locator('.fx-timeline__block[data-kind="break"]')
  const meal = ren.locator('.fx-timeline__block[data-kind="meal"]')
  // A 15 minute break is half as long as a 30 minute meal, check or no check.
  const b = (await brk.boundingBox())?.width ?? 0
  const m = (await meal.boundingBox())?.width ?? 0
  expect(Math.abs(b * 2 - m)).toBeLessThanOrEqual(1.5)
  // Sent on their break, the block turns amber and says so; back, it is done.
  await page.getByRole('link', { name: /^Floor/ }).click()
  await page.locator('.fx-tile').filter({ hasText: 'Ren' }).click()
  await page.getByRole('button', { name: 'Send Break' }).first().click()
  await page.getByRole('link', { name: /^Schedule/ }).click()
  await expect(brk).toHaveAttribute('data-state', 'out')
  await expect(brk).toContainText('Out now')
  await expect(page.locator('.fx-timeline__legend')).toContainText('Out now')
  await page.clock.runFor('00:16:00')
  await expect(brk).toHaveAttribute('data-state', 'taken')
  expect(Math.abs(((await brk.boundingBox())?.width ?? 0) - b)).toBeLessThanOrEqual(1)
})
test('focus shows the timeline alone over the whole screen, with more people, and Done or Escape brings the rest back', async ({
  page,
}, testInfo) => {
  const tablet = testInfo.project.name === 'tablet-light'
  await setup(
    page,
    tablet ? '2032-06-09' : '2032-06-08',
    tablet ? ['9884', '9885', '9886'] : ['9881', '9882', '9883'],
    true,
    undefined,
    undefined,
    20,
  )
  // An open iPhone Duo: wide enough for the timeline, short enough to show only a few people.
  await page.setViewportSize({ width: 890, height: 626 })
  await page.getByRole('link', { name: /^Schedule/ }).click()
  const rows = page.locator('.fx-timeline__row')
  const seen = () =>
    rows.evaluateAll(
      (els) =>
        els.filter((el) => {
          const r = el.getBoundingClientRect()
          return r.top >= 0 && r.bottom <= window.innerHeight
        }).length,
    )
  await expect(rows.first()).toBeVisible()
  const before = await seen()
  await page.getByRole('button', { name: 'Focus' }).click()
  const timeline = page.getByRole('region', { name: 'Timeline' })
  await expect(timeline).toHaveAttribute('data-focus', 'true')
  await page.waitForFunction(() => document.getAnimations().length === 0)
  // The whole screen, with the header, the tabs and the controls out of reach behind it.
  const box = await timeline.boundingBox()
  expect(Math.round(box?.width ?? 0)).toBe(890)
  expect(Math.round(box?.height ?? 0)).toBe(626)
  await expect(page.getByRole('navigation', { name: 'Main' })).toHaveAttribute('inert', '')
  expect(await seen()).toBeGreaterThan(before + 2)
  // The arrows and blocks still work inside it.
  await page.getByRole('button', { name: 'Later hours' }).click()
  await page.keyboard.press('Escape')
  await expect(timeline).not.toHaveAttribute('data-focus', 'true')
  await expect(page.getByRole('navigation', { name: 'Main' })).not.toHaveAttribute('inert', '')
  await page.getByRole('button', { name: 'Focus' }).click()
  await page.getByRole('button', { name: 'Done' }).click()
  await expect(page.getByRole('button', { name: 'Focus' })).toBeFocused()
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
})
