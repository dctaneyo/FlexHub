import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'

let problems: string[] = []

test.beforeEach(async ({ page }) => {
  problems = []
  page.on('pageerror', (error) => problems.push(`pageerror: ${error.message}`))
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(`console: ${message.text()}`)
  })
  await page.goto('/system')
  await page.evaluate(() => document.fonts.ready)
  await expect(page.getByRole('heading', { name: 'Overlays and pickers' })).toBeVisible()
})

test.afterEach(() => {
  expect(problems).toEqual([])
})

/** Waits for entry animations to finish so geometry checks measure the resting position. */
async function settle(page: Page) {
  await page.waitForFunction(() =>
    document.getAnimations().every((a) => a.effect?.getTiming().iterations === Infinity),
  )
}

async function scan(page: Page, options: { skip?: string[] } = {}) {
  await settle(page)
  const results = await new AxeBuilder({ page })
    .disableRules(options.skip ?? [])
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
    .analyze()
  return results.violations.map((v) => ({
    rule: v.id,
    impact: v.impact,
    targets: v.nodes.slice(0, 3).map((n) => n.target.join(' ')),
  }))
}

async function tooSmall(page: Page, scope: string) {
  return page.evaluate((root) => {
    const small: string[] = []
    const container = document.querySelector(root)
    if (!container) return ['scope not found']
    const selector =
      'button, [role="switch"], [role="checkbox"], [role="radio"], [role="option"], [role="menuitem"], [role="slider"], [role="spinbutton"], input, textarea'
    for (const el of container.querySelectorAll<HTMLElement>(selector)) {
      const box = el.getBoundingClientRect()
      if (box.width === 0 || box.height === 0) continue
      if (box.width < 47.5 || box.height < 47.5) {
        const name = el.getAttribute('aria-label') ?? el.textContent?.trim().slice(0, 24)
        small.push(
          `${el.getAttribute('role') ?? el.tagName.toLowerCase()} "${name}" ${Math.round(box.width)}x${Math.round(box.height)}`,
        )
      }
    }
    return small
  }, scope)
}

test.describe('Sheet', () => {
  test('opens as a labeled dialog, anchored for the screen size', async ({ page }) => {
    await page.getByRole('button', { name: 'Edit team member' }).tap()
    const dialog = page.getByRole('dialog', { name: 'Edit team member' })
    await expect(dialog).toBeVisible()
    await settle(page)
    const box = await dialog.boundingBox()
    const view = page.viewportSize()
    if (!box || !view) throw new Error('no geometry')
    if (view.width < 768) {
      // Phone: rises from the bottom edge and spans the full width.
      expect(Math.round(box.x)).toBe(0)
      expect(Math.round(box.width)).toBe(view.width)
      expect(Math.round(box.y + box.height)).toBe(view.height)
    } else {
      // Tablet and desktop: a floating pane on the right, 12px clear of the edges.
      expect(Math.round(box.width)).toBe(448)
      expect(Math.round(box.x + box.width)).toBe(view.width - 12)
      expect(Math.round(box.height)).toBe(view.height - 24)
    }
  })

  test('locks the page behind it, and gives focus back when it closes', async ({ page }) => {
    const opener = page.getByRole('button', { name: 'Edit team member' })
    await opener.tap()
    await expect(page.getByRole('dialog')).toBeVisible()

    expect(await page.evaluate(() => document.documentElement.style.overflow)).toBe('hidden')
    await expect(page.locator('#root')).toHaveAttribute('inert', '')

    const before = await page.evaluate(() => window.scrollY)
    await page.mouse.wheel(0, 600)
    expect(await page.evaluate(() => window.scrollY)).toBe(before)

    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    expect(await page.evaluate(() => document.documentElement.style.overflow)).toBe('')
    await expect(page.locator('#root')).not.toHaveAttribute('inert', /.*/)
    await expect(opener).toBeFocused()
  })

  test('keeps keyboard focus inside while open', async ({ page }) => {
    await page.getByRole('button', { name: 'Edit team member' }).tap()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible()
    for (let i = 0; i < 14; i++) {
      await page.keyboard.press('Tab')
      const inside = await page.evaluate(() => !!document.activeElement?.closest('[role="dialog"]'))
      expect(inside, `focus left the dialog on Tab ${i + 1}`).toBe(true)
    }
    for (let i = 0; i < 14; i++) {
      await page.keyboard.press('Shift+Tab')
      const inside = await page.evaluate(() => !!document.activeElement?.closest('[role="dialog"]'))
      expect(inside, `focus left the dialog on Shift+Tab ${i + 1}`).toBe(true)
    }
  })

  test('closes when you tap outside it', async ({ page }) => {
    await page.getByRole('button', { name: 'Edit team member' }).tap()
    await expect(page.getByRole('dialog')).toBeVisible()
    await page.touchscreen.tap(4, 4)
    await expect(page.getByRole('dialog')).toHaveCount(0)
  })

  test('passes accessibility checks and every target is at least 48px', async ({ page }) => {
    await page.getByRole('button', { name: 'Edit team member' }).tap()
    await expect(page.getByRole('dialog')).toBeVisible()
    expect(await scan(page)).toEqual([])
    expect(await tooSmall(page, '[role="dialog"]')).toEqual([])
  })
})

test.describe('ConfirmDialog and Toast', () => {
  test('starts on Cancel, and Escape cancels without removing', async ({ page }) => {
    await page.getByRole('button', { name: 'Remove from roster' }).tap()
    const dialog = page.getByRole('alertdialog', { name: 'Remove Niah from the roster?' })
    await expect(dialog).toBeVisible()
    await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    await expect(page.getByRole('status')).not.toContainText('Removed Niah')
  })

  test('confirming shows an Undo toast that can be tapped', async ({ page }) => {
    await page.getByRole('button', { name: 'Remove from roster' }).tap()
    await page.getByRole('alertdialog').getByRole('button', { name: 'Remove' }).tap()
    const status = page.getByRole('status')
    await expect(status).toContainText('Removed Niah')
    await status.getByRole('button', { name: 'Undo' }).tap()
    await expect(status).not.toContainText('Removed Niah')
  })

  test('an Undo can itself confirm with a new message', async ({ page }) => {
    await page.getByRole('button', { name: 'Stop timer' }).tap()
    const status = page.getByRole('status')
    await expect(status).toContainText('Stopped Niah at 23:41')
    await status.getByRole('button', { name: 'Undo' }).tap()
    await expect(status).toContainText('Timer restored')
  })

  test('the toast sits inside the screen and stays tappable', async ({ page }) => {
    await page.getByRole('button', { name: 'Stop timer' }).tap()
    const action = page.getByRole('status').getByRole('button', { name: 'Undo' })
    await expect(action).toBeVisible()
    // It slides up from below the screen; measure it once it has landed.
    await page.waitForFunction(() =>
      document.getAnimations().every((a) => a.effect?.getTiming().iterations === Infinity),
    )
    const box = await action.boundingBox()
    const view = page.viewportSize()
    if (!box || !view) throw new Error('no geometry')
    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width).toBeLessThanOrEqual(view.width)
    expect(box.y + box.height).toBeLessThanOrEqual(view.height)
    expect(box.height).toBeGreaterThanOrEqual(47.5)
  })

  test('the confirm dialog passes accessibility checks', async ({ page }) => {
    await page.getByRole('button', { name: 'Remove from roster' }).tap()
    await expect(page.getByRole('alertdialog')).toBeVisible()
    expect(await scan(page)).toEqual([])
  })
})

test.describe('Menu', () => {
  test('opens inside the screen with the first item focused', async ({ page }) => {
    await page.getByRole('button', { name: 'Actions for Niah' }).tap()
    const menu = page.getByRole('menu', { name: 'Actions for Niah' })
    await expect(menu).toBeVisible()
    await expect(menu.getByRole('menuitem', { name: 'Edit' })).toBeFocused()
    const box = await menu.boundingBox()
    const view = page.viewportSize()
    if (!box || !view) throw new Error('no geometry')
    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.y).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width).toBeLessThanOrEqual(view.width)
    expect(box.y + box.height).toBeLessThanOrEqual(view.height)
  })

  test('arrow keys move, Escape closes and returns focus to the button', async ({ page }) => {
    const trigger = page.getByRole('button', { name: 'Actions for Niah' })
    await trigger.tap()
    await page.keyboard.press('ArrowDown')
    await expect(page.getByRole('menuitem', { name: 'Mark as call-out' })).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('menu')).toHaveCount(0)
    await expect(trigger).toBeFocused()
  })

  test('choosing Edit closes the menu and opens the sheet', async ({ page }) => {
    await page.getByRole('button', { name: 'Actions for Niah' }).tap()
    await page.getByRole('menuitem', { name: 'Edit' }).tap()
    await expect(page.getByRole('menu')).toHaveCount(0)
    await expect(page.getByRole('dialog', { name: 'Edit team member' })).toBeVisible()
  })

  test('tapping outside closes it without choosing anything', async ({ page }) => {
    await page.getByRole('button', { name: 'Actions for Niah' }).tap()
    await expect(page.getByRole('menu')).toBeVisible()
    await page.touchscreen.tap(4, 4)
    await expect(page.getByRole('menu')).toHaveCount(0)
    await expect(page.getByRole('dialog')).toHaveCount(0)
  })

  test('passes accessibility checks and items are at least 48px', async ({ page }) => {
    await page.getByRole('button', { name: 'Actions for Niah' }).tap()
    await expect(page.getByRole('menu')).toBeVisible()
    // A transient popover is not page content, so the "everything inside a landmark" rule
    // does not apply to it. Everything else is still checked.
    expect(await scan(page, { skip: ['region'] })).toEqual([])
    expect(await tooSmall(page, '[role="menu"]')).toEqual([])
  })
})

test.describe('Picker and Combobox', () => {
  test('choosing an option updates the field and closes the sheet', async ({ page }) => {
    const trigger = page.getByRole('button', { name: /Break timing/ })
    await expect(trigger).toContainText('Ideal')
    await trigger.tap()
    if ((page.viewportSize()?.width ?? 0) >= 768) {
      // A wider screen: a short list drops down from the field instead of a sheet.
      const menu = page.getByRole('menu', { name: 'Break timing' })
      await expect(menu.getByRole('menuitemradio', { name: /Ideal/ })).toHaveAttribute(
        'aria-checked',
        'true',
      )
      await menu.getByRole('menuitemradio', { name: /Earliest/ }).tap()
      await expect(menu).toHaveCount(0)
      await expect(trigger).toContainText('Earliest')
      await expect(trigger).toBeFocused()
      return
    }
    const sheet = page.getByRole('dialog', { name: 'Break timing' })
    await expect(sheet.getByRole('option', { name: /Ideal/ })).toHaveAttribute(
      'aria-selected',
      'true',
    )
    await sheet.getByRole('option', { name: /Earliest/ }).tap()
    await expect(sheet).toHaveCount(0)
    await expect(trigger).toContainText('Earliest')
    await expect(trigger).toBeFocused()
  })

  test('searching narrows the list by preferred or grid name', async ({ page }) => {
    await page.getByRole('button', { name: /Team member/ }).tap()
    const search = page.getByRole('searchbox', { name: 'Search Team member' })
    // On a touch screen the keyboard does not come up by itself: the search waits for a tap.
    await expect(search).not.toBeFocused()
    await search.fill('kha')
    // One match, plus the offer to add what was typed (the demo allows creating names).
    const match = page.getByRole('option', { name: 'Jordan Kh.' })
    await expect(page.getByRole('option')).toHaveCount(2)
    await expect(match).toHaveCount(1)
    await match.tap()
    await expect(page.getByRole('button', { name: /Team member/ })).toContainText('Jordan Kh.')
  })

  test('offers to add a name that is not on the roster', async ({ page }) => {
    await page.getByRole('button', { name: /Team member/ }).tap()
    await page.getByRole('searchbox').fill('Marcus')
    await page.getByRole('option', { name: 'Add "Marcus"' }).tap()
    await expect(page.getByRole('status')).toContainText("Added Marcus to today's roster")
  })

  test('both pass accessibility checks with large tap targets', async ({ page }) => {
    await page.getByRole('button', { name: /Break timing/ }).tap()
    const wide = (page.viewportSize()?.width ?? 0) >= 768
    const popup = wide ? '[role="menu"]' : '[role="dialog"]'
    await expect(page.locator(popup)).toBeVisible()
    expect(await scan(page, wide ? { skip: ['region'] } : undefined)).toEqual([])
    expect(await tooSmall(page, popup)).toEqual([])
    await page.keyboard.press('Escape')

    await page.getByRole('button', { name: /Team member/ }).tap()
    await expect(page.getByRole('dialog')).toBeVisible()
    expect(await scan(page)).toEqual([])
    expect(await tooSmall(page, '[role="dialog"]')).toEqual([])
  })
})

test.describe('DateField', () => {
  test('shows the month, pages forward and picks a day', async ({ page }) => {
    const trigger = page.getByRole('button', { name: /Schedule date/ })
    await expect(trigger).toContainText('Mon, Nov 30')
    await trigger.tap()
    const sheet = page.getByRole('dialog', { name: 'Schedule date' })
    await expect(sheet.getByRole('heading', { name: 'November 2026' })).toBeVisible()
    await expect(sheet.getByRole('button', { name: 'Monday, November 30' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await sheet.getByRole('button', { name: 'Next month' }).tap()
    await expect(sheet.getByRole('heading', { name: 'December 2026' })).toBeVisible()
    await sheet.getByRole('button', { name: 'Friday, December 4' }).tap()
    await expect(sheet).toHaveCount(0)
    await expect(trigger).toContainText('Fri, Dec 4')
  })

  test('days are big enough to tap and the sheet passes accessibility checks', async ({ page }) => {
    await page.getByRole('button', { name: /Schedule date/ }).tap()
    await expect(page.getByRole('dialog')).toBeVisible()
    expect(await tooSmall(page, '[role="dialog"]')).toEqual([])
    expect(await scan(page)).toEqual([])
  })
})

test.describe('TimeField scrubber', () => {
  async function open(page: Page) {
    await page.getByRole('button', { name: /Shift starts/ }).tap()
    const sheet = page.getByRole('dialog', { name: 'Shift starts' })
    await expect(sheet).toBeVisible()
    return { sheet, slider: sheet.getByRole('slider', { name: 'Shift starts' }) }
  }

  test('starts on the current time with the ruler lined up under the center', async ({ page }) => {
    const { slider, sheet } = await open(page)
    await expect(slider).toHaveAttribute('aria-valuenow', '300')
    await expect(slider).toHaveAttribute('aria-valuetext', '5:00 AM')
    await expect(sheet.locator('.fx-time__readout')).toContainText('5:00a')
    // The ruler starts at midnight: 5:00a is 20 quarter-hours in, at 28px each.
    expect(await slider.evaluate((el) => el.scrollLeft)).toBe(20 * 28)
  })

  test('a real touch swipe changes the time and snaps to a quarter-hour', async ({ page }) => {
    const { slider } = await open(page)
    await page.waitForFunction(() =>
      document.getAnimations().every((a) => a.effect?.getTiming().iterations === Infinity),
    )
    const box = await slider.boundingBox()
    if (!box) throw new Error('no geometry')
    const client = await page.context().newCDPSession(page)
    await client.send('Input.synthesizeScrollGesture', {
      x: Math.round(box.x + box.width / 2),
      y: Math.round(box.y + box.height / 2),
      xDistance: -168, // a finger dragging left moves the ruler forward in time: six quarters
      yDistance: 0,
      gestureSourceType: 'touch',
      speed: 500,
    })
    await expect
      .poll(async () => Number(await slider.getAttribute('aria-valuenow')), { timeout: 5000 })
      .toBeGreaterThan(300)
    // Wait for snapping to settle, then check the ruler rests exactly on a tick.
    await expect
      .poll(async () => (await slider.evaluate((el) => el.scrollLeft)) % 28, { timeout: 5000 })
      .toBeLessThan(0.75)
    const value = Number(await slider.getAttribute('aria-valuenow'))
    expect(value % 15).toBe(0)
    const scrollLeft = await slider.evaluate((el) => el.scrollLeft)
    // Resting on a tick: scroll distance maps exactly to minutes since midnight.
    expect(Math.round(scrollLeft / 28) * 15).toBe(value)
    expect(value).toBe(300 + 6 * 15)
  })

  test('buttons nudge by a quarter-hour or an hour, and the ruler follows', async ({ page }) => {
    const { slider, sheet } = await open(page)
    await sheet.getByRole('button', { name: 'Forward 1 hour' }).tap()
    await sheet.getByRole('button', { name: 'Forward 15 minutes' }).tap()
    await expect(slider).toHaveAttribute('aria-valuetext', '6:15 AM')
    await expect(sheet.locator('.fx-time__readout')).toContainText('6:15a')
    await expect
      .poll(async () => slider.evaluate((el) => el.scrollLeft))
      .toBeCloseTo((375 / 15) * 28, 0)
  })

  test('the arrow keys move the slider', async ({ page }) => {
    const { slider } = await open(page)
    await slider.focus()
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('ArrowRight')
    await expect(slider).toHaveAttribute('aria-valuenow', '330')
    await page.keyboard.press('PageUp')
    await expect(slider).toHaveAttribute('aria-valuenow', '390')
    await page.keyboard.press('End')
    await expect(slider).toHaveAttribute('aria-valuenow', '1440')
    await page.keyboard.press('Home')
    await expect(slider).toHaveAttribute('aria-valuenow', '0')
  })

  test('only confirming changes the shift time', async ({ page }) => {
    const trigger = page.getByRole('button', { name: /Shift starts/ })
    await expect(trigger).toContainText('5:00a')
    const { sheet } = await open(page)
    await sheet.getByRole('button', { name: 'Forward 1 hour' }).tap()
    await sheet.getByRole('button', { name: 'Cancel' }).tap()
    await expect(trigger).toContainText('5:00a')

    await trigger.tap()
    await page.getByRole('button', { name: 'Forward 1 hour' }).tap()
    await page.getByRole('button', { name: 'Set time' }).tap()
    await expect(trigger).toContainText('6:00a')
  })

  test('passes accessibility checks and every target is at least 48px', async ({ page }) => {
    await open(page)
    expect(await scan(page)).toEqual([])
    expect(await tooSmall(page, '[role="dialog"]')).toEqual([])
  })
})

test.describe('Ruler', () => {
  test('draws quarter-hour ticks and labels the shaded spike and now marker', async ({ page }) => {
    const ruler = page.locator('.fx-ruler[data-orientation="horizontal"]').first()
    await expect(ruler.getByRole('img', { name: /Spike at 10:00a/ })).toBeAttached()
    await expect(ruler.getByRole('img', { name: 'Now' })).toBeAttached()
    expect(await ruler.locator('[data-tick]').count()).toBe(17)
    const band = await ruler.getByRole('img', { name: /Spike/ }).boundingBox()
    const rail = await ruler.boundingBox()
    if (!band || !rail) throw new Error('no geometry')
    // 10:00a is 8 quarters in at 20px each; the band is 4 quarters wide.
    expect(Math.round(band.x - rail.x)).toBe(160)
    expect(Math.round(band.width)).toBe(80)
  })

  test('hour ticks are taller than quarter ticks', async ({ page }) => {
    const heights = await page.evaluate(() => {
      const ruler = document.querySelector('.fx-ruler[data-orientation="horizontal"]')
      const height = (kind: string) =>
        ruler?.querySelector<HTMLElement>(`[data-tick="${kind}"]`)?.getBoundingClientRect()
          .height ?? 0
      return { hour: height('hour'), half: height('half'), quarter: height('quarter') }
    })
    expect(heights.hour).toBeGreaterThan(heights.half)
    expect(heights.half).toBeGreaterThan(heights.quarter)
  })
})
test.describe('Dim', () => {
  const dim = (page: import('@playwright/test').Page, selector: string) =>
    page.evaluate((sel) => {
      const el = document.querySelector(sel) as HTMLElement
      const m = /rgba?\(([^)]+)\)/.exec(getComputedStyle(el).backgroundColor)
      return Number(m?.[1]?.split(/[ ,/]+/).filter(Boolean)[3] ?? 1)
    }, selector)
  test('a sheet and a menu both dim the page behind them, on a phone and a tablet', async ({
    page,
  }) => {
    await page.getByRole('button', { name: 'Edit team member' }).tap()
    await expect(page.getByRole('dialog', { name: 'Edit team member' })).toBeVisible()
    await page.waitForFunction(() =>
      document.getAnimations().every((a) => a.effect?.getTiming().iterations === Infinity),
    )
    expect(await dim(page, '.fx-scrim')).toBeGreaterThanOrEqual(0.3)
    await page.keyboard.press('Escape')
    await page.waitForFunction(() =>
      document.getAnimations().every((a) => a.effect?.getTiming().iterations === Infinity),
    )
    await page.getByRole('button', { name: 'Actions for Niah' }).tap()
    await expect(page.getByRole('menu', { name: 'Actions for Niah' })).toBeVisible()
    await page.waitForFunction(() =>
      document.getAnimations().every((a) => a.effect?.getTiming().iterations === Infinity),
    )
    expect(await dim(page, '.fx-popover-scrim')).toBeGreaterThanOrEqual(0.3)
  })
})
