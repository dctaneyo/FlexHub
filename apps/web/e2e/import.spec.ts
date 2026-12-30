import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'

// The reader itself is covered by server tests and by the model comparison on real photos, so
// here the server's answer is faked and the screen is what is tested.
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
  ...extra,
})
const answer = {
  gridDate: '2031-03-10',
  notes: [],
  rows: [
    row({
      gridName: 'Okafor, Dana',
      employeeId: '7001',
      badges: ['TL'],
      isTl: true,
      startMin: 300,
      endMin: 900,
    }),
    row({
      gridName: 'Kahale, Noelani',
      employeeId: '7002',
      badges: ['ODTM'],
      startMin: 360,
      endMin: 870,
    }),
    row({
      gridName: 'Tran, Minh',
      employeeId: '7003',
      startMin: 420,
      endMin: 960,
      warnings: ['The times give 8.50 paid hours but the grid shows 7.50.'],
    }),
    row({
      group: 'PRESENTATION',
      gridName: 'Cer, Francisc',
      employeeId: '7004',
      startMin: 360,
      endMin: 870,
    }),
  ],
}

async function fakeReader(page: Page, bodies: string[]) {
  await page.route('**/api/import/status', (route) => route.fulfill({ json: { available: true } }))
  await page.route('**/api/import/grid', async (route) => {
    bodies.push(route.request().postData() ?? '')
    await route.fulfill({ json: { ...answer, model: 'test' } })
  })
}
async function photoFile(page: Page) {
  const base64 = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 40
    canvas.height = 30
    canvas.getContext('2d')?.fillRect(0, 0, 20, 15)
    return canvas.toDataURL('image/jpeg').split(',')[1] as string
  })
  return { name: 'grid.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(base64, 'base64') }
}
async function readPhotos(page: Page) {
  await page.getByRole('button', { name: 'Import the grid' }).click()
  await page.getByRole('button', { name: 'Use photos instead' }).click()
  await page.getByLabel('Photos of the daily grid').setInputFiles(await photoFile(page))
  await expect(page.getByText('Photo 1')).toBeVisible()
  await page.getByRole('button', { name: 'Read the grid' }).click()
  await expect(page.getByRole('heading', { name: 'Check the team' })).toBeVisible()
}

test('reads photos, shows what was found, adds only what you accept, and is safe to repeat', async ({
  page,
}) => {
  const bodies: string[] = []
  await fakeReader(page, bodies)
  await page.goto('/team')
  await readPhotos(page)

  // The photos were sent as a JPEG file, and the screen moved to the day they are for.
  expect(bodies[0]).toContain('filename="photo-1.jpg"')
  expect(bodies[0]).toContain('Content-Type: image/jpeg')
  await expect(page.getByText('3 in Fulfillment: 3 new, 0 changed, 0 already there.')).toBeVisible()
  await expect(page.getByText('Not added, other departments: PRESENTATION (1).')).toBeVisible()
  // A row that does not add up is listed first, explained, and left unticked.
  await expect(page.getByText(/Check this: The times give 8\.50/)).toBeVisible()
  await expect(page.getByRole('checkbox', { name: /Tran, Minh/ })).toHaveAttribute(
    'aria-checked',
    'false',
  )
  await expect(page.getByRole('button', { name: /^Add 2 to / })).toBeVisible()
  await page.waitForFunction(() =>
    document.getAnimations().every((a) => a.effect?.getTiming().iterations === Infinity),
  )
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])

  await page.getByRole('button', { name: /^Add 2 to / }).click()
  await expect(page.getByRole('button').filter({ hasText: 'Dana' })).toContainText('5a–3p')
  await expect(page.getByRole('button').filter({ hasText: 'Dana' })).toContainText('TL')
  await expect(page.getByRole('button').filter({ hasText: 'Noelani' })).toContainText('ODTM')
  await expect(page.getByRole('button').filter({ hasText: 'Minh' })).toHaveCount(0)
  await expect(page.getByRole('button').filter({ hasText: 'Cer' })).toHaveCount(0)

  // Reading the same grid again changes nothing, and ticking the flagged row adds it.
  await readPhotos(page)
  await expect(page.getByText('3 in Fulfillment: 1 new, 0 changed, 2 already there.')).toBeVisible()
  await page.getByRole('checkbox', { name: /Tran, Minh/ }).click()
  await page.getByRole('button', { name: /^Add 1 to / }).click()
  await expect(page.getByRole('button').filter({ hasText: 'Minh' })).toBeVisible()
})

test('says plainly when the photos cannot be read', async ({ page }) => {
  await page.route('**/api/import/status', (route) => route.fulfill({ json: { available: true } }))
  await page.route('**/api/import/grid', (route) =>
    route.fulfill({ status: 502, json: { error: 'reader-failed' } }),
  )
  await page.goto('/team')
  await page.getByRole('button', { name: 'Import the grid' }).click()
  await page.getByRole('button', { name: 'Use photos instead' }).click()
  await page.getByLabel('Photos of the daily grid').setInputFiles(await photoFile(page))
  await page.getByRole('button', { name: 'Read the grid' }).click()
  await expect(page.getByRole('alert')).toContainText('could not be read')
  // The photo is kept, so trying again does not mean choosing it again.
  await expect(page.getByText('Photo 1')).toBeVisible()
})

test('pasting is always offered, and photos only when this server can read them', async ({
  page,
}) => {
  await page.route('**/api/import/status', (route) => route.fulfill({ json: { available: false } }))
  await page.goto('/team')
  await page.getByRole('button', { name: 'Import the grid' }).click()
  const sheet = page.getByRole('dialog', { name: 'Import the daily grid' })
  await expect(sheet.getByLabel('Daily grid')).toBeVisible()
  await expect(sheet.getByRole('button', { name: 'Use photos instead' })).toHaveCount(0)
})
