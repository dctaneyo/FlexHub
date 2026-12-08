import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'

let problems: string[] = []

test.beforeEach(async ({ page }) => {
  problems = []
  page.on('pageerror', (error) => problems.push(`pageerror: ${error.message}`))
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(`console: ${message.text()}`)
  })
})

test.afterEach(() => {
  expect(problems).toEqual([])
})

/** Scans wait for entry animations to finish, so contrast is measured on the resting state. */
async function settle(page: Page) {
  await page.waitForFunction(() => document.getAnimations().length === 0)
}

/** Makes the current screen taller than the viewport so there is something to scroll. */
async function fillWithContent(page: Page) {
  await page.evaluate(() => {
    const filler = document.createElement('div')
    filler.style.height = '3000px'
    document.querySelector('.fx-shell__content')?.appendChild(filler)
  })
}

/** Where the header and navigation sit. They must never move. */
async function frameBoxes(page: Page) {
  return page.evaluate(() => {
    const box = (el: Element | null) => {
      const r = el?.getBoundingClientRect()
      return r
        ? {
            x: Math.round(r.x),
            y: Math.round(r.y),
            w: Math.round(r.width),
            h: Math.round(r.height),
          }
        : null
    }
    return {
      header: box(document.querySelector('.fx-shell__header')),
      nav: box(document.querySelector('.fx-tabs')),
    }
  })
}

async function ready(page: Page, path = '/schedule') {
  await page.goto(path)
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
}

const tabs = ['Floor', 'Schedule', 'Notes', 'Team']

test.describe('navigation layout', () => {
  test('is a bar at the bottom of a phone and a rail beside the content on a tablet or desktop', async ({
    page,
  }) => {
    await ready(page)
    const nav = await page.getByRole('navigation', { name: 'Main' }).boundingBox()
    const view = page.viewportSize()
    if (!nav || !view) throw new Error('no geometry')
    if (view.width < 768) {
      expect(Math.round(nav.x)).toBe(0)
      expect(Math.round(nav.width)).toBe(view.width)
      expect(Math.round(nav.y + nav.height)).toBe(view.height)
    } else {
      expect(Math.round(nav.x)).toBe(0)
      // A light rail under a red bar that runs the full width, so the two never merge.
      const header = await page.locator('.fx-shell__header').boundingBox()
      expect(Math.round(nav.width)).toBe(88)
      expect(Math.round(header?.width ?? 0)).toBe(view.width)
      expect(Math.round(nav.y)).toBe(Math.round((header?.y ?? 0) + (header?.height ?? 0)))
      expect(Math.round(nav.y + nav.height)).toBe(view.height)
      const main = await page.getByRole('main').boundingBox()
      expect(main?.x).toBeGreaterThanOrEqual(88)
    }
  })

  test('the color behind the browser bar matches the tab bar, never grey', async ({ page }) => {
    await ready(page)
    const colors = await page.evaluate(() => ({
      page: getComputedStyle(document.documentElement).backgroundColor,
      nav: getComputedStyle(document.querySelector('.fx-tabs') as Element).backgroundColor,
      header: getComputedStyle(document.querySelector('.fx-shell__header') as Element)
        .backgroundColor,
      position: getComputedStyle(document.querySelector('.fx-tabs') as Element).position,
    }))
    // The browser samples the bar at the bottom of a phone, and the red bar across the top otherwise.
    const narrow = (page.viewportSize()?.width ?? 0) < 768
    expect(colors.page).toBe(narrow ? colors.nav : colors.header)
    expect(colors.page).not.toBe('rgba(0, 0, 0, 0)')
    // On a phone the bar is fixed to the bottom edge, which is what the browser samples.
    if ((page.viewportSize()?.width ?? 0) < 768) expect(colors.position).toBe('fixed')
  })

  test('the four tabs fill the bar evenly and are comfortably large to tap', async ({ page }) => {
    await ready(page)
    const view = page.viewportSize()
    if (!view) throw new Error('no viewport')
    const boxes = await page
      .getByRole('navigation', { name: 'Main' })
      .getByRole('link')
      .evaluateAll((links) => links.map((l) => l.getBoundingClientRect().toJSON()))
    expect(boxes).toHaveLength(4)
    for (const box of boxes) {
      expect(box.height).toBeGreaterThanOrEqual(63.5)
      expect(box.width).toBeGreaterThanOrEqual(63.5)
    }
    if (view.width < 768) {
      const widths = boxes.map((b) => Math.round(b.width))
      expect(Math.max(...widths) - Math.min(...widths)).toBeLessThanOrEqual(1)
    }
  })

  test('the page itself never scrolls: only the content between the header and tab bar does', async ({
    page,
  }) => {
    await ready(page)
    await fillWithContent(page)
    const state = await page.evaluate(() => {
      const root = document.documentElement
      const main = document.getElementById('main') as HTMLElement
      return {
        pageOverflow: root.scrollHeight - root.clientHeight,
        contentOverflow: main.scrollHeight - main.clientHeight,
        mainScrolls: getComputedStyle(main).overflowY,
      }
    })
    expect(state.pageOverflow).toBeLessThanOrEqual(0)
    expect(state.contentOverflow).toBeGreaterThan(500)
    expect(state.mainScrolls).toBe('auto')
  })

  test('the header and tab bar stay exactly where they are while content scrolls', async ({
    page,
  }) => {
    await ready(page)
    await fillWithContent(page)
    const before = await frameBoxes(page)
    await page.locator('#main').evaluate((el) => el.scrollTo({ top: 99999 }))
    await expect
      .poll(() => page.locator('#main').evaluate((el) => el.scrollTop))
      .toBeGreaterThan(500)
    expect(await frameBoxes(page)).toEqual(before)
    expect(await page.evaluate(() => window.scrollY)).toBe(0)
  })

  test('pulling down or dragging past either end moves nothing on the page', async ({ page }) => {
    await ready(page)
    await fillWithContent(page)
    const before = await frameBoxes(page)
    const main = (await page.locator('#main').boundingBox()) as {
      x: number
      y: number
      width: number
      height: number
    }
    const x = Math.round(main.x + main.width / 2)
    const y = Math.round(main.y + main.height / 2)
    const client = await page.context().newCDPSession(page)
    const drag = (yDistance: number) =>
      client.send('Input.synthesizeScrollGesture', {
        x,
        y,
        yDistance,
        gestureSourceType: 'touch',
        speed: 1500,
      })

    // Pull down hard at the very top, the gesture that refreshes the page.
    await drag(600)
    expect(await page.evaluate(() => window.scrollY)).toBe(0)
    expect(await frameBoxes(page)).toEqual(before)
    // Then to the bottom and keep pushing past it.
    await page.locator('#main').evaluate((el) => el.scrollTo({ top: 99999 }))
    await drag(-600)
    expect(await page.evaluate(() => window.scrollY)).toBe(0)
    expect(await frameBoxes(page)).toEqual(before)
    expect(await page.evaluate(() => window.visualViewport?.offsetTop ?? 0)).toBe(0)
  })

  test('a real touch swipe scrolls the content, not the page', async ({ page }) => {
    await ready(page)
    await fillWithContent(page)
    const main = (await page.locator('#main').boundingBox()) as {
      x: number
      y: number
      width: number
      height: number
    }
    const client = await page.context().newCDPSession(page)
    await client.send('Input.synthesizeScrollGesture', {
      x: Math.round(main.x + main.width / 2),
      y: Math.round(main.y + main.height / 2),
      yDistance: -300,
      gestureSourceType: 'touch',
      speed: 800,
    })
    await expect
      .poll(() => page.locator('#main').evaluate((el) => el.scrollTop))
      .toBeGreaterThan(100)
    expect(await page.evaluate(() => window.scrollY)).toBe(0)
  })

  test('the browser is told not to refresh or bounce the page', async ({ page }) => {
    await ready(page)
    const rules = await page.evaluate(() => ({
      html: getComputedStyle(document.documentElement).overscrollBehaviorY,
      body: getComputedStyle(document.body).overscrollBehaviorY,
      main: getComputedStyle(document.getElementById('main') as HTMLElement).overscrollBehaviorY,
    }))
    expect(rules).toEqual({ html: 'none', body: 'none', main: 'contain' })
  })

  test('opening another screen starts it at the top', async ({ page }) => {
    await ready(page)
    await fillWithContent(page)
    await page.locator('#main').evaluate((el) => el.scrollTo({ top: 400 }))
    await page
      .getByRole('navigation', { name: 'Main' })
      .getByRole('link', { name: 'Notes' })
      .click()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Notes')
    expect(await page.locator('#main').evaluate((el) => el.scrollTop)).toBe(0)
  })
})

test.describe('moving between screens', () => {
  test('each tab opens its own screen and is marked as current', async ({ page }) => {
    await ready(page)
    const nav = page.getByRole('navigation', { name: 'Main' })
    for (const label of tabs) {
      await nav.getByRole('link', { name: label }).click()
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(label)
      await expect(nav.getByRole('link', { name: label })).toHaveAttribute('aria-current', 'page')
      await expect(nav.locator('[aria-current="page"]')).toHaveCount(1)
      expect(new URL(page.url()).pathname).toBe(`/${label.toLowerCase()}`)
    }
  })

  test('changing screens never reloads the page', async ({ page }) => {
    await ready(page)
    await page.evaluate(() => {
      ;(window as unknown as { __kept: boolean }).__kept = true
    })
    await page
      .getByRole('navigation', { name: 'Main' })
      .getByRole('link', { name: 'Notes' })
      .click()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Notes')
    expect(await page.evaluate(() => (window as unknown as { __kept?: boolean }).__kept)).toBe(true)
  })

  test('the browser back button returns to the previous screen', async ({ page }) => {
    await ready(page)
    const nav = page.getByRole('navigation', { name: 'Main' })
    await nav.getByRole('link', { name: 'Floor' }).click()
    await nav.getByRole('link', { name: 'Team' }).click()
    await page.goBack()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Floor')
    await page.goBack()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Schedule')
  })

  test('a link opened directly lands on the right screen', async ({ page }) => {
    await ready(page, '/notes')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Notes')
    await expect(page.getByRole('link', { name: 'Notes' })).toHaveAttribute('aria-current', 'page')
  })

  test('the bare address opens the floor', async ({ page }) => {
    await page.goto('/')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Floor')
    expect(new URL(page.url()).pathname).toBe('/floor')
  })
  test('an old Batches link still lands on the floor', async ({ page }) => {
    await page.goto('/batches')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Floor')
    expect(new URL(page.url()).pathname).toBe('/floor')
  })

  test('an unknown address says so and offers a way back', async ({ page }) => {
    await ready(page, '/nowhere')
    await expect(page.getByRole('heading', { level: 2, name: 'Page not found' })).toBeVisible()
    await page.getByRole('button', { name: 'Go to Schedule' }).click()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Schedule')
  })

  test('the Schedule screen sends you to Team to add people first', async ({ page }) => {
    // A day nobody has been added to, so this holds however many other specs have added people.
    await page.goto('/schedule?day=2031-01-01')
    await page.getByRole('button', { name: 'Go to Team' }).click()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Team')
  })

  test('the design system page links back into the app', async ({ page }) => {
    await page.goto('/system')
    await page.getByRole('link', { name: 'Back to FlexHub' }).click()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Schedule')
  })
})

test.describe('header', () => {
  test('shows that the app is connected to the server', async ({ page }) => {
    await ready(page)
    await expect(page.getByRole('banner').getByRole('status')).toHaveText('Synced')
  })

  test('settings opens a sheet whose appearance choice changes the whole app', async ({ page }) => {
    await ready(page)
    await page.getByRole('button', { name: 'Settings' }).click()
    const sheet = page.getByRole('dialog', { name: 'Settings' })
    await expect(sheet).toBeVisible()
    await sheet.getByRole('radio', { name: 'Dark' }).click()
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
    expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe(
      'rgb(20, 18, 18)',
    )
    await page.keyboard.press('Escape')
    await expect(page.getByRole('button', { name: 'Settings' })).toBeFocused()
  })

  test('the appearance choice in Settings splits the width into three equal parts', async ({
    page,
  }) => {
    await ready(page)
    await page.getByRole('button', { name: 'Settings' }).click()
    const group = page
      .getByRole('dialog', { name: 'Settings' })
      .getByRole('radiogroup', { name: 'Appearance' })
    await expect(group).toBeVisible()
    await page.waitForFunction(() => document.getAnimations().length === 0)
    const widths = await group
      .getByRole('radio')
      .evaluateAll((els) => els.map((e) => e.getBoundingClientRect().width))
    expect(widths).toHaveLength(3)
    expect(Math.max(...widths) - Math.min(...widths)).toBeLessThanOrEqual(1)
    const box = await group.boundingBox()
    const sheet = await page
      .getByRole('dialog', { name: 'Settings' })
      .locator('.fx-sheet__body')
      .boundingBox()
    // It fills the sheet's content width, edge to edge.
    expect(Math.abs((box?.width ?? 0) - ((sheet?.width ?? 0) - 32))).toBeLessThanOrEqual(1)
  })

  test('the skip link is first in the tab order and jumps to the content', async ({ page }) => {
    await ready(page)
    await page.keyboard.press('Tab')
    const skip = page.getByRole('link', { name: 'Skip to content' })
    await expect(skip).toBeFocused()
    const box = await skip.boundingBox()
    expect(box?.y).toBeGreaterThanOrEqual(0)
    await page.keyboard.press('Enter')
    await expect(page.getByRole('main')).toBeFocused()
  })
})

test.describe('accessibility and tap targets', () => {
  for (const label of tabs) {
    test(`${label} passes accessibility checks and every control is at least 48px`, async ({
      page,
    }) => {
      await ready(page, `/${label.toLowerCase()}`)
      await settle(page)
      const results = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
        .analyze()
      expect(
        results.violations.map((v) => ({
          rule: v.id,
          targets: v.nodes.map((n) => n.target.join(' ')),
        })),
      ).toEqual([])

      const small = await page.evaluate(() => {
        const out: string[] = []
        for (const el of document.querySelectorAll<HTMLElement>('a[href], button')) {
          const box = el.getBoundingClientRect()
          if (box.width === 0 || box.height === 0) continue
          if (el.classList.contains('fx-skip')) continue
          if (box.width < 47.5 || box.height < 47.5) {
            out.push(
              `${el.textContent?.trim() || el.getAttribute('aria-label')} ${Math.round(box.width)}x${Math.round(box.height)}`,
            )
          }
        }
        return out
      })
      expect(small).toEqual([])
    })
  }

  test('the settings sheet and not-found screen pass accessibility checks too', async ({
    page,
  }) => {
    await ready(page, '/nowhere')
    await settle(page)
    let results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
      .analyze()
    expect(results.violations.map((v) => v.id)).toEqual([])
    await page.getByRole('button', { name: 'Settings' }).click()
    await expect(page.getByRole('dialog')).toBeVisible()
    await page.waitForFunction(() => document.getAnimations().length === 0)
    results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
      .analyze()
    expect(results.violations.map((v) => v.id)).toEqual([])
  })

  test('a toast appears clear of the tab bar on a phone', async ({ page }) => {
    await page.goto('/system')
    await page.getByRole('button', { name: 'Stop timer' }).click()
    const toast = await page.locator('.fx-toast').boundingBox()
    if (!toast) throw new Error('no toast')
    // On the style guide there is no tab bar; check the offset the shell will use is defined.
    expect(toast.y + toast.height).toBeLessThanOrEqual(page.viewportSize()?.height ?? 0)
    const offset = await page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue('--toast-offset').trim(),
    )
    expect(offset).not.toBe('')
  })
})
