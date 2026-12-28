import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

test.describe('/system style guide', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/system')
    await expect(page.getByRole('heading', { name: 'Quarter' })).toBeVisible()
    await page.evaluate(() => document.fonts.ready)
  })

  test('has no accessibility violations, including real color contrast', async ({ page }) => {
    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
      .analyze()
    const summary = results.violations.map((v) => ({
      rule: v.id,
      impact: v.impact,
      targets: v.nodes.slice(0, 3).map((n) => n.target.join(' ')),
    }))
    expect(summary).toEqual([])
  })

  test('every control you tap is at least 48px in both directions', async ({ page }) => {
    const tooSmall = await page.evaluate(() => {
      const selector =
        'button, [role="switch"], [role="checkbox"], [role="radio"], [role="spinbutton"], input, textarea, a[href]'
      const small: string[] = []
      for (const el of document.querySelectorAll<HTMLElement>(selector)) {
        const box = el.getBoundingClientRect()
        if (box.width === 0 || box.height === 0) continue
        if (box.width < 47.5 || box.height < 47.5) {
          const name = el.getAttribute('aria-label') ?? el.textContent?.trim().slice(0, 30)
          small.push(
            `${el.tagName.toLowerCase()} "${name}" ${Math.round(box.width)}x${Math.round(box.height)}`,
          )
        }
      }
      return small
    })
    expect(tooSmall).toEqual([])
  })

  test('primary actions are at least 56px tall', async ({ page }) => {
    const heights = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('.fx-button[data-size="primary"]')].map(
        (el) => el.getBoundingClientRect().height,
      ),
    )
    expect(heights.length).toBeGreaterThan(0)
    for (const height of heights) expect(height).toBeGreaterThanOrEqual(55.5)
  })

  test('nothing scrolls sideways', async ({ page }) => {
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    )
    expect(overflow).toBeLessThanOrEqual(0)
  })

  test('shipped CSS has no hover rules, and glass, gradients and shadows only come from tokens', async ({
    page,
  }) => {
    const found = await page.evaluate(async () => {
      const bad: string[] = []
      // Gradients, blur and shadows are defined once as custom properties on :root (tokens.css);
      // every other rule may only refer to them with var(--…).
      const raw = (value: string) =>
        value.trim() !== '' && !/^(none|var\(--[\w-]+\))$/.test(value.trim())
      for (const sheet of document.styleSheets) {
        const walk = (rules: CSSRuleList) => {
          for (const rule of rules) {
            if ('cssRules' in rule && (rule as CSSGroupingRule).cssRules)
              walk((rule as CSSGroupingRule).cssRules)
            const text = rule.cssText
            if (/:hover/.test(text)) bad.push(`hover: ${text.slice(0, 60)}`)
            if (!(rule instanceof CSSStyleRule)) continue
            const st = rule.style
            const isRoot = /(^|,)\s*:root\b/.test(rule.selectorText)
            for (const prop of st) {
              const value = st.getPropertyValue(prop)
              if (prop.startsWith('--')) {
                if (!isRoot && /gradient\(|blur\(/.test(value))
                  bad.push(`token outside :root: ${rule.selectorText} ${prop}`)
                continue
              }
              // Hard-edged stripes (repeating-linear-gradient) are allowed anywhere.
              const soft = value.replace(/repeating-linear-gradient\(/g, '')
              if (/gradient\(/.test(soft) && !/var\(--/.test(value))
                bad.push(`gradient: ${rule.selectorText} ${prop}`)
              if (/backdrop-filter$/.test(prop) && raw(value))
                bad.push(`glass: ${rule.selectorText} ${value}`)
              if (prop === 'box-shadow' && raw(value))
                bad.push(`shadow: ${rule.selectorText} ${value}`)
            }
          }
        }
        walk(sheet.cssRules)
      }
      return bad
    })
    expect(found).toEqual([])
  })
  test('segmented controls never leave dead space inside their border', async ({ page }) => {
    const gaps = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('.fx-segmented')].map((group) => {
        // The glass capsule's own padding and the gaps between options are part of the design.
        const style = getComputedStyle(group)
        // The white capsule behind the chosen option is not an option.
        const options = [...group.children].filter((el) => !el.classList.contains('fx-choice-pill'))
        const kids = options.length
        const inner =
          group.clientWidth -
          Number.parseFloat(style.paddingLeft) -
          Number.parseFloat(style.paddingRight) -
          Math.max(0, kids - 1) * (Number.parseFloat(style.columnGap) || 0)
        const used = options.reduce((sum, el) => sum + (el as HTMLElement).offsetWidth, 0)
        return { label: group.getAttribute('aria-label'), gap: Math.round(inner - used) }
      }),
    )
    expect(gaps.length).toBeGreaterThan(0)
    for (const { label, gap } of gaps)
      expect(Math.abs(gap), `${label} has ${gap}px of empty space`).toBeLessThanOrEqual(1)
  })

  test('uses Archivo, not a fallback', async ({ page }) => {
    // Other language subsets list the space too and stay unloaded, so check Latin letters and digits without a space.
    const loaded = await page.evaluate(() =>
      document.fonts.check('800 16px "Archivo Variable"', 'Floor10:45'),
    )
    expect(loaded).toBe(true)
    const family = await page.evaluate(() => getComputedStyle(document.body).fontFamily)
    expect(family).toContain('Archivo Variable')
  })
})

test.describe('touch interactions', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/system')
    await page.evaluate(() => document.fonts.ready)
  })

  test('tapping a switch turns it on and off', async ({ page }) => {
    const sw = page.getByRole('switch', { name: 'Include team leaders' })
    await expect(sw).toHaveAttribute('aria-checked', 'false')
    await sw.locator('..').tap()
    await expect(sw).toHaveAttribute('aria-checked', 'true')
    await sw.locator('..').tap()
    await expect(sw).toHaveAttribute('aria-checked', 'false')
  })

  test('a mixed checkbox becomes checked, then unchecked', async ({ page }) => {
    const box = page.getByRole('checkbox', { name: 'All spikes confirmed' })
    await expect(box).toHaveAttribute('aria-checked', 'mixed')
    await box.tap()
    await expect(box).toHaveAttribute('aria-checked', 'true')
    await box.tap()
    await expect(box).toHaveAttribute('aria-checked', 'false')
  })

  test('choosing an option in a group selects only that option', async ({ page }) => {
    const training = page.getByRole('radio', { name: /Training/ })
    await training.tap()
    await expect(training).toHaveAttribute('aria-checked', 'true')
    await expect(page.getByRole('radio', { name: /Recognition/ })).toHaveAttribute(
      'aria-checked',
      'false',
    )
  })

  test('the stepper changes by one and stops at its limits', async ({ page }) => {
    const value = page.getByRole('spinbutton', { name: 'Extra team members' })
    await expect(value).toHaveText('15')
    await page.getByRole('button', { name: 'Increase Extra team members' }).tap()
    await expect(value).toHaveText('16')
    await value.focus()
    await page.keyboard.press('End')
    await expect(value).toHaveText('60')
    await expect(page.getByRole('button', { name: 'Increase Extra team members' })).toBeDisabled()
  })

  test('typing in a field updates it and clears the error when valid', async ({ page }) => {
    const id = page.getByLabel('Employee ID')
    await expect(page.getByRole('alert')).toContainText('4-digit ID')
    await id.fill('1258')
    await expect(page.getByRole('alert')).toHaveCount(0)
    await expect(id).not.toHaveAttribute('aria-invalid', 'true')
  })
})
