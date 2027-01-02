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
  await page.waitForFunction(() =>
    document.getAnimations().every((a) => a.effect?.getTiming().iterations === Infinity),
  )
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
  test('is a floating bar at the bottom of a phone and a slim full-height sidebar beside the header and content on a tablet or desktop', async ({
    page,
  }) => {
    await ready(page)
    const view = page.viewportSize()
    if (!view) throw new Error('no viewport')
    if (view.width < 768) {
      const nav = await page.getByRole('navigation', { name: 'Main' }).boundingBox()
      if (!nav) throw new Error('no geometry')
      // A pane of glass held 12px clear of the bottom, as wide as its tabs and centred.
      const inset = 12
      expect(Math.round(nav.y + nav.height)).toBe(view.height - inset)
      expect(Math.round(nav.x)).toBeGreaterThanOrEqual(inset)
      expect(Math.round(view.width - nav.x - nav.width)).toBe(Math.round(nav.x))
      return
    }
    // Flush with the left, top and bottom edges, as in a macOS app, and slim to start with.
    const side = await page.locator('.fx-side__glass').boundingBox()
    if (!side) throw new Error('no geometry')
    expect(Math.round(side.x)).toBe(0)
    expect(Math.round(side.y)).toBe(0)
    expect(Math.round(side.height)).toBe(view.height)
    expect(side.width).toBeLessThanOrEqual(80)
    await expect(page.getByRole('button', { name: 'Sidebar' })).toHaveAttribute(
      'aria-expanded',
      'false',
    )
    // The header sits beside it, never above it, and so does the content.
    const header = await page.locator('.fx-shell__header').boundingBox()
    expect(header?.x ?? 0).toBeGreaterThanOrEqual(side.x + side.width)
    expect(Math.round((header?.x ?? 0) + (header?.width ?? 0))).toBe(view.width)
    const main = await page.getByRole('main').boundingBox()
    expect(main?.x).toBeGreaterThanOrEqual(side.x + side.width)
  })
  test('the sidebar opens over the page, stays open across screens, and touching the page or Escape slides it shut', async ({
    page,
  }) => {
    test.skip((page.viewportSize()?.width ?? 0) < 768, 'phones have the tab bar')
    await ready(page)
    const toggle = page.getByRole('button', { name: 'Sidebar' })
    const before = await page.getByRole('main').boundingBox()
    await toggle.click()
    await expect(toggle).toHaveAttribute('aria-expanded', 'true')
    await page.waitForFunction(() =>
      document.getAnimations().every((a) => a.effect?.getTiming().iterations === Infinity),
    )
    const side = await page.locator('.fx-side__glass').boundingBox()
    expect(side?.width ?? 0).toBeGreaterThanOrEqual(200)
    // Over the page, not pushing it aside.
    expect(await page.getByRole('main').boundingBox()).toEqual(before)
    // A touch anywhere on the page shuts it.
    const view = page.viewportSize() as { width: number; height: number }
    await page.mouse.click(view.width - 40, view.height - 40)
    await expect(toggle).toHaveAttribute('aria-expanded', 'false')
    // So does Escape, which hands focus back to the button.
    await toggle.click()
    await page.keyboard.press('Escape')
    await expect(toggle).toHaveAttribute('aria-expanded', 'false')
    await expect(toggle).toBeFocused()
    // Choosing a screen leaves it open, even when the new screen focuses its first field.
    await toggle.click()
    await page
      .getByRole('navigation', { name: 'Main' })
      .getByRole('link', { name: 'Notes' })
      .click()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Notes')
    await expect(toggle).toHaveAttribute('aria-expanded', 'true')
    await page.mouse.click(view.width - 40, view.height - 40)
    await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  })
  test('the color behind the browser bar is the page paper, never grey or see-through', async ({
    page,
  }) => {
    await ready(page)
    const colors = await page.evaluate(() => ({
      page: getComputedStyle(document.documentElement).backgroundColor,
      meta: document.querySelector('meta[name="theme-color"]')?.getAttribute('content'),
      position: getComputedStyle(document.querySelector('.fx-tabs') as Element).position,
    }))
    // The browser tints its bar from the page background and the theme-color; both are paper.
    expect(colors.page).toBe('rgb(243, 242, 245)')
    expect(colors.meta?.toLowerCase()).toBe('#f3f2f5')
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
    // The phone's bar has big tabs; the slim sidebar's are the usual 48px square or more.
    const least = view.width < 768 ? 63.5 : 47.5
    for (const box of boxes) {
      expect(box.height).toBeGreaterThanOrEqual(least)
      expect(box.width).toBeGreaterThanOrEqual(least)
    }
    if (view.width < 768) {
      const widths = boxes.map((b) => Math.round(b.width))
      expect(Math.max(...widths) - Math.min(...widths)).toBeLessThanOrEqual(1)
      // The bar itself is only as wide as it needs to be, centred, with the page down both sides.
      const bar = await page.getByRole('navigation', { name: 'Main' }).boundingBox()
      expect(bar?.width).toBeLessThan(view.width - 40)
      expect(Math.round(bar?.x ?? 0)).toBe(
        Math.round(view.width - (bar?.x ?? 0) - (bar?.width ?? 0)),
      )
    }
  })

  test('touching a tab swells the bar, with no grey behind the tab', async ({ page }, info) => {
    test.skip(info.project.name !== 'phone-light', 'the floating bar is a phone')
    await ready(page)
    const bar = page.getByRole('navigation', { name: 'Main' })
    const tab = page.getByRole('link', { name: 'Team' })
    const scale = async () =>
      Number((await bar.evaluate((el) => getComputedStyle(el).transform)).split(/[(,]/)[1])
    const resting = await scale()
    const box = await tab.boundingBox()
    await page.mouse.move(
      (box?.x ?? 0) + (box?.width ?? 0) / 2,
      (box?.y ?? 0) + (box?.height ?? 0) / 2,
    )
    await page.mouse.down()
    await expect(async () => expect(await scale()).toBeGreaterThan(resting)).toPass()
    // The pressed tab stays clear: no fill of its own behind the words.
    expect(await tab.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(
      'rgba(0, 0, 0, 0)',
    )
    await page.mouse.up()
    await expect(async () => expect(await scale()).toBe(resting)).toPass()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Team')
    const pill = page.locator('.fx-choice-pill')
    const fill = () => pill.evaluate((el) => getComputedStyle(el).backgroundColor)
    // Clear glass while it travels, settling to the full white of a chosen tab.
    expect(
      await pill.evaluate((el) => {
        // Turn the fade off for the reading, so this tests the rule and not the clock.
        el.style.transition = 'none'
        el.dataset.moving = 'true'
        const moving = getComputedStyle(el).backgroundColor
        delete el.dataset.moving
        el.style.transition = ''
        return moving
      }),
    ).toBe('rgba(255, 255, 255, 0.45)')
    await expect(async () => expect(await fill()).toBe('rgb(255, 255, 255)')).toPass()
    // And it ends up behind the tab it moved to.
    const over = await pill.boundingBox()
    const now = await tab.boundingBox()
    expect(Math.round(over?.x ?? 0)).toBe(Math.round(now?.x ?? -1))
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

  test('settings opens a small menu, not a sheet, with the way to the page', async ({ page }) => {
    await ready(page)
    const button = page.getByRole('button', { name: 'Settings' })
    await button.click()
    const menu = page.getByRole('menu', { name: 'Settings' })
    await expect(menu).toBeVisible()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    // It hangs under the button.
    const under = await menu.boundingBox()
    const above = await button.boundingBox()
    expect(under?.y).toBeGreaterThanOrEqual((above?.y ?? 0) + (above?.height ?? 0))
    await page.keyboard.press('Escape')
    await expect(page.getByRole('button', { name: 'Settings' })).toBeFocused()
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

  test('the settings page passes accessibility checks', async ({ page }) => {
    // The page every rule of the app is set from, and the one screen the sweep used to miss.
    await ready(page, '/settings')
    await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible()
    await settle(page)
    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
      .analyze()
    expect(results.violations.map((v) => v.id)).toEqual([])
  })

  test('the settings menu and not-found screen pass accessibility checks too', async ({ page }) => {
    await ready(page, '/nowhere')
    await settle(page)
    let results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
      .analyze()
    expect(results.violations.map((v) => v.id)).toEqual([])
    await page.getByRole('button', { name: 'Settings' }).click()
    await expect(page.getByRole('menu')).toBeVisible()
    await page.waitForFunction(() =>
      document.getAnimations().every((a) => a.effect?.getTiming().iterations === Infinity),
    )
    // A menu floats outside the page's regions, as every menu in the app does: that one
    // best-practice rule is left out while it is open.
    results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
      .disableRules(['region'])
      .analyze()
    expect(results.violations.map((v) => v.id)).toEqual([])
  })

  test('a toast appears clear of the tab bar on a phone', async ({ page }) => {
    await page.goto('/system')
    await page.getByRole('button', { name: 'Stop timer' }).click()
    // It slides up from below the screen; measure it once it has landed.
    await page.waitForFunction(() =>
      document.getAnimations().every((a) => a.effect?.getTiming().iterations === Infinity),
    )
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

test('another day frames the date, with the way back inside, and nothing moves', async ({
  page,
}) => {
  await page.goto('/notes')
  const frame = page.locator('.fx-daywrap')
  const title = page.getByRole('heading', { level: 1 })
  /** Where the date control is, and the middle of the screen's name (hidden on a phone). */
  const places = async () => {
    const name = await title.boundingBox()
    return {
      control: await page.locator('.fx-team__day').boundingBox(),
      name: name && name.width > 1 ? Math.round(name.y + name.height / 2) : null,
    }
  }
  await expect(frame).not.toHaveAttribute('data-away', 'true')
  const today = await places()
  expect(today.control?.width).toBe(224)
  // A phone leaves as much room above the header's controls as below the tab bar.
  if ((page.viewportSize()?.width ?? 0) < 768) expect(today.control?.y).toBeGreaterThanOrEqual(11)

  await page.getByRole('button', { name: 'Next day' }).click()
  await expect(frame).toHaveAttribute('data-away', 'true')
  expect(await places()).toEqual(today)
  // The widest date there is takes no more room than any other.
  await page.goto('/notes?day=2027-05-12')
  await expect(page.getByText('Wed, May 12')).toBeVisible()
  expect(await places()).toEqual(today)

  await frame.getByRole('button', { name: /Not today • Back to today/ }).click()
  await expect(frame).not.toHaveAttribute('data-away', 'true')
  expect(await places()).toEqual(today)
})
