import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'

test.beforeEach(({ browserName }, testInfo) => {
  test.skip(testInfo.project.name !== 'phone-light' || browserName !== 'chromium', 'phone only')
})
const DAY = '2031-09-22'
// Made-up people in the shape of the real grid.
const GRID = `AP2
Asset Protection
APS
Aaa, Pat (7001)12p-830p (8.00)
Target Security Specialist
Bbb, Sam (7002)9a-2p (5.00)
Food and Beverage2
Consumables
Consumables
Ccc, Lee (7003)TL6a-230p (8.00)
BUN, SONIA (7004)6p-10p (4.00)
Fulfillment4
Fulfillment
Fulfillment
Ddd, Kim (7005)ODTM6a-230p (8.50)
Eee, Jo (7006)mSE7a-330p (8.00)
Ggg, RJ (7007)TL630a-3p (8.00)
KWO, WESLEY (7008)8a-430p (8.00)
Service and Engagement3
Service and Engagement
Cash Office
Kkk, Lilia (7009) *6a-8a (2.00)
Checkout Advocate
Kkk, Lilia (7009) *8a-2p (5.50)
Service and Engagement TL
Mmm, James (7010)TL8a-4p (7.50)
Specialty Sales1
Apparel and Accessories
Style
Ppp, Dee (7011)7a-330p (8.00)`

const open = async (page: Page) => {
  await page.getByRole('button', { name: 'Import the grid' }).click()
  const sheet = page.getByRole('dialog', { name: 'Import the daily grid' })
  await sheet.getByLabel('Daily grid').fill(GRID)
  await sheet.getByRole('button', { name: 'Read the grid' }).click()
  return page.getByRole('dialog', { name: 'Check the team' })
}
const person = (page: Page, text: string | RegExp) =>
  page.getByRole('button').filter({ hasText: text })

test('pasting the whole grid reads every work center, and the day opens on Fulfillment', async ({
  page,
}) => {
  await page.clock.install({ time: new Date(2031, 8, 22, 9, 0) })
  await page.goto(`/team?day=${DAY}`)
  const review = await open(page)
  // 12 lines, and Lilia's two are one shift.
  await expect(review).toContainText('11 team members: 11 new, 0 changed, 0 already there.')
  // Each work center is a group, with what the grid said about it checked: nothing is flagged.
  await expect(review.getByRole('listitem', { name: 'Fulfillment', exact: true })).toContainText(
    '4 people',
  )
  await expect(review.getByRole('listitem', { name: 'Market' })).toContainText('2 people')
  await expect(review.getByRole('listitem', { name: 'AP' })).toContainText('2 people')
  await expect(review.getByRole('note')).toHaveCount(0)
  // Fulfillment is open to look over; the others are one tap away.
  await expect(review.getByText('Kwo, Wesley')).toBeVisible()
  await expect(review.getByText('Ccc, Lee')).toHaveCount(0)
  await review.getByRole('button', { name: 'Show Market' }).click()
  await expect(review.getByText('Ccc, Lee')).toBeVisible()
  expect(await new AxeBuilder({ page }).analyze().then((r) => r.violations)).toEqual([])
  await review.getByRole('button', { name: /^Add 11 to/ }).click()
  await expect(page.getByText(/^Added 11 to/)).toBeVisible()
  // More than one work center is on the day, so Team opens on Fulfillment.
  const chips = page.getByRole('group', { name: 'Work center' })
  await expect(chips.getByRole('button', { name: /^Fulfillment/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await expect(person(page, /^Wesley/)).toBeVisible()
  await expect(person(page, /^Sonia/)).toHaveCount(0)
  // Fulfillment comes first, then All.
  await expect(chips.getByRole('button').first()).toHaveText(/^Fulfillment/)
  await expect(chips.getByRole('button').nth(1)).toHaveText(/^All/)
  // On the narrowest phone the chips slide sideways on their own; the page never does.
  await page.setViewportSize({ width: 320, height: 640 })
  const sideways = await page.evaluate(() => {
    const main = document.querySelector('#main') as HTMLElement
    const row = document.querySelector('.fx-chips') as HTMLElement
    return {
      page: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      main: main.scrollWidth - main.clientWidth,
      chipsSlide: row.scrollWidth > row.clientWidth,
    }
  })
  expect(sideways).toEqual({ page: 0, main: 0, chipsSlide: true })
  await page.setViewportSize({ width: 390, height: 844 })
  await chips.getByRole('button', { name: /^All/ }).click()
  await expect(person(page, /^Sonia/)).toBeVisible()
  // Names are tidied, two-letter first names are kept, and the shift is as the grid said.
  await expect(person(page, /^RJ/)).toContainText('6:30a–3p')
  // Lilia's two shifts in one work center are one shift.
  await expect(person(page, /^Lilia/)).toHaveCount(1)
  await expect(person(page, /^Lilia/)).toContainText('6a–2p')
  // The Floor and the schedule are Fulfillment's.
  await page.getByRole('link', { name: /^Schedule/ }).click()
  await page.getByRole('button', { name: 'Build schedule' }).click()
  await expect(page.getByText('Schedule built.')).toBeVisible()
  await expect(page.getByText('Sonia')).toHaveCount(0)
  await expect(page.getByText('Lee', { exact: true })).toHaveCount(0)
  await page.getByRole('link', { name: /^Floor/ }).click()
  // Four in Fulfillment, and the team lead is not timed for batches.
  await expect(page.locator('.fx-tile')).toHaveCount(3)
  await expect(page.getByRole('region', { name: 'Helping from other work centers' })).toHaveCount(0)
})

test('pasting the same grid again changes nothing, and says so', async ({ page }) => {
  await page.clock.install({ time: new Date(2031, 8, 23, 9, 0) })
  await page.goto('/team?day=2031-09-23')
  let review = await open(page)
  await review.getByRole('button', { name: /^Add 11 to/ }).click()
  await expect(page.getByText(/^Added 11 to/)).toBeVisible()
  review = await open(page)
  await expect(review).toContainText('11 team members: 0 new, 0 changed, 11 already there.')
  await expect(review.getByRole('button', { name: 'Nothing to add' })).toBeDisabled()
})

test('a count that does not match the grid is said, and unreadable text is refused', async ({
  page,
}) => {
  await page.goto('/team?day=2031-09-24')
  await page.getByRole('button', { name: 'Import the grid' }).click()
  const sheet = page.getByRole('dialog', { name: 'Import the daily grid' })
  await sheet.getByLabel('Daily grid').fill('hello there')
  await sheet.getByRole('button', { name: 'Read the grid' }).click()
  await expect(sheet.getByText('No team members were found')).toBeVisible()
  // One of the three the grid says Fulfillment has is missing from the paste.
  await sheet
    .getByLabel('Daily grid')
    .fill(
      'Fulfillment3\nFulfillment\nFulfillment\nDdd, Kim (7021)6a-230p (8.50)\nEee, Jo (7022)7a-330p (8.00)',
    )
  await sheet.getByRole('button', { name: 'Read the grid' }).click()
  await expect(page.getByRole('note')).toContainText(
    'The grid says Fulfillment has 3 but 2 were read.',
  )
})

test('a work center that is not on the list is added to it', async ({ page }) => {
  await page.goto('/team?day=2031-09-25')
  await page.getByRole('button', { name: 'Import the grid' }).click()
  const sheet = page.getByRole('dialog', { name: 'Import the daily grid' })
  await sheet
    .getByLabel('Daily grid')
    .fill('Pharmacy1\nPharmacy\nTechs\nDdd, Kim (7031)6a-230p (8.50)')
  await sheet.getByRole('button', { name: 'Read the grid' }).click()
  const review = page.getByRole('dialog', { name: 'Check the team' })
  await expect(review.getByRole('note')).toContainText('New work center: Pharmacy › Techs')
  await review.getByRole('button', { name: /^Add 1 to/ }).click()
  await expect(page.getByText(/^Added 1 to/)).toBeVisible()
  await page.goto('/settings')
  const list = page.getByRole('region', { name: 'Work centers' })
  await expect(list).toContainText('Pharmacy')
  await expect(list).toContainText('Techs')
})

test('the SFS team is picked from Fulfillment only', async ({ page }) => {
  await page.clock.install({ time: new Date(2031, 8, 30, 9, 0) })
  await page.goto('/team?day=2031-09-30')
  const review = await open(page)
  await review.getByRole('button', { name: /^Add 11 to/ }).click()
  await expect(page.getByText(/^Added 11 to/)).toBeVisible()
  await page.getByRole('button', { name: 'More for the team' }).click()
  await page.getByRole('menuitem', { name: 'SFS team' }).click()
  const sheet = page.getByRole('dialog', { name: 'SFS team today' })
  // Fulfillment's own, not the team lead; nobody from the other work centers.
  for (const name of ['Kim', 'Jo', 'Wesley'])
    await expect(sheet.getByRole('checkbox', { name })).toBeVisible()
  for (const name of ['Lee', 'Sonia', 'Dee', 'Pat', 'Sam', 'James'])
    await expect(sheet.getByRole('checkbox', { name })).toHaveCount(0)
  await expect(sheet.getByRole('checkbox')).toHaveCount(3)
})

test('pasting again moves someone to the work center the grid now says, instead of adding a second shift', async ({
  page,
}) => {
  await page.clock.install({ time: new Date(2031, 9, 1, 9, 0) })
  await page.goto('/team?day=2031-10-01')
  const grid = (center: string) =>
    center === 'Fulfillment'
      ? 'Fulfillment2\nFulfillment\nFulfillment\nAaa, Kim (7401)6a-230p (8.00)\nBbb, Jo (7402)7a-330p (8.00)'
      : 'Fulfillment1\nFulfillment\nFulfillment\nBbb, Jo (7402)7a-330p (8.00)\nGeneral Merchandise1\nGeneral Merchandise\nInbound\nAaa, Kim (7401)6a-230p (8.00)'
  const paste = async (text: string) => {
    await page.getByRole('button', { name: 'Import the grid' }).click()
    const sheet = page.getByRole('dialog', { name: 'Import the daily grid' })
    await sheet.getByLabel('Daily grid').fill(text)
    await sheet.getByRole('button', { name: 'Read the grid' }).click()
    return page.getByRole('dialog', { name: 'Check the team' })
  }
  // The day starts with her in Fulfillment, however that happened.
  let review = await paste(grid('Fulfillment'))
  await review.getByRole('button', { name: /^Add 2 to/ }).click()
  await expect(page.getByText(/^Added 2 to/)).toBeVisible()
  // The grid now has her in Inbound.
  review = await paste(grid('Inbound'))
  await expect(review).toContainText('2 team members: 0 new, 1 changed, 1 already there.')
  await review.getByRole('button', { name: /^Add 1 to/ }).click()
  await expect(page.getByText(/^Added 1 to/)).toBeVisible()
  const chips = page.getByRole('group', { name: 'Work center' })
  await chips.getByRole('button', { name: /^All/ }).click()
  // One Kim, in Inbound, and not in Fulfillment.
  await expect(person(page, /^Kim/)).toHaveCount(1)
  await expect(person(page, /^Kim/)).toContainText('Inbound')
  await chips.getByRole('button', { name: /^Fulfillment/ }).click()
  await expect(person(page, /^Kim/)).toHaveCount(0)
  await expect(person(page, /^Jo/)).toBeVisible()
})

test('someone in the wrong work center is moved from their shift, without taking them off the day', async ({
  page,
}) => {
  await page.clock.install({ time: new Date(2031, 9, 2, 9, 0) })
  await page.goto('/team?day=2031-10-02')
  const review = await open(page)
  await review.getByRole('button', { name: /^Add 11 to/ }).click()
  await expect(page.getByText(/^Added 11 to/)).toBeVisible()
  // Kim is in Fulfillment; she works in Inbound today. Her panel says where she is.
  await person(page, /^Kim/).click()
  const panel = page.getByRole('dialog', { name: 'Kim' })
  await expect(panel).toContainText('Fulfillment · 6a–2:30p')
  // Changing where they work sits under More, with the rest of their day.
  await panel.getByRole('button', { name: /^More/ }).click()
  await expect(panel.getByRole('group', { name: "Kim's day" })).toContainText('Works in')
  await expect(panel.getByRole('group', { name: "Kim's day" })).toContainText('Fulfillment')
  await panel.getByRole('button', { name: 'Change work center' }).click()
  const shift = page.getByRole('dialog', { name: 'Shift for Kim' })
  await shift.getByRole('button', { name: /^Works in today/ }).click()
  await page
    .getByRole('dialog', { name: 'Works in today' })
    .getByRole('option', { name: 'Inbound', exact: true })
    .click()
  await shift.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText(/^Kim now .*Now in Inbound/)).toBeVisible()
  // Still on the day, now under Inbound and not Fulfillment.
  const chips = page.getByRole('group', { name: 'Work center' })
  await expect(chips.getByRole('button', { name: /^Inbound/ })).toBeVisible()
  await expect(person(page, /^Kim/)).toHaveCount(0)
  await chips.getByRole('button', { name: /^Inbound/ }).click()
  await expect(person(page, /^Kim/)).toBeVisible()
})

test('the grid as it comes straight from the page, with each count on its own line, reads the same', async ({
  page,
}) => {
  await page.clock.install({ time: new Date(2031, 9, 3, 9, 0) })
  await page.goto('/team?day=2031-10-03')
  const apart = GRID.replace(/^([A-Za-z &-]+?)(\d+)$/gm, '$1\n$2')
  await page.getByRole('button', { name: 'Import the grid' }).click()
  const sheet = page.getByRole('dialog', { name: 'Import the daily grid' })
  await sheet.getByLabel('Daily grid').fill(apart)
  await sheet.getByRole('button', { name: 'Read the grid' }).click()
  const review = page.getByRole('dialog', { name: 'Check the team' })
  await expect(review).toContainText('11 team members: 11 new, 0 changed, 0 already there.')
  await expect(review.getByRole('listitem', { name: 'Fulfillment', exact: true })).toContainText(
    '4 people',
  )
  await expect(review.getByRole('listitem', { name: 'Market' })).toContainText('2 people')
  await expect(review.getByRole('note')).toHaveCount(0)
})

test('what was pasted, and how it was read, can be looked at again', async ({ page }) => {
  await page.clock.install({ time: new Date(2031, 9, 4, 9, 0) })
  await page.goto('/team?day=2031-10-04')
  const review = await open(page)
  await review.getByRole('button', { name: /^Add 11 to/ }).click()
  await expect(page.getByText(/^Added 11 to/)).toBeVisible()
  await page.getByRole('button', { name: 'More for the team' }).click()
  await page.getByRole('menuitem', { name: 'Import history' }).click()
  const history = page.getByRole('dialog', { name: 'Import history' })
  await history
    .getByRole('button', { name: /11 added/ })
    .first()
    .click()
  const detail = page.getByRole('dialog', { name: /^Pasted/ })
  await expect(detail.getByLabel('What was pasted')).toHaveValue(/Aaa, Pat \(7001\)/)
  await expect(detail).toContainText('All counts match.')
  await expect(detail).toContainText('Fulfillment (4)')
  await expect(detail).toContainText('Fulfillment: the grid says 4, 4 read')
})
