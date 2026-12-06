import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { contrast } from './contrast'

const css = readFileSync(resolve(import.meta.dirname, 'tokens.css'), 'utf8')

type Mode = 'light' | 'dark'

/** Reads every `--name: light-dark(#light, #dark)` token. */
function colorTokens(): Record<string, Record<Mode, string>> {
  const tokens: Record<string, Record<Mode, string>> = {}
  for (const m of css.matchAll(
    /--([\w-]+):\s*light-dark\(\s*(#[0-9a-f]{6})\s*,\s*(#[0-9a-f]{6})\s*\)/gi,
  )) {
    tokens[m[1] as string] = { light: m[2] as string, dark: m[3] as string }
  }
  return tokens
}

/** Reads every plain `--name: value` token. */
function plainTokens(): Record<string, string> {
  const tokens: Record<string, string> = {}
  for (const m of css.matchAll(/--([\w-]+):\s*([^;]+);/g)) {
    if (!(m[2] as string).startsWith('light-dark('))
      tokens[m[1] as string] = (m[2] as string).trim()
  }
  return tokens
}

const colors = colorTokens()
const plain = plainTokens()

// [foreground, background, minimum ratio]
const TEXT = 4.5
const BODY = 7
const GRAPHIC = 3
const pairs: Array<[string, string, number]> = [
  ['ink', 'paper', BODY],
  ['ink', 'sheet', BODY],
  ['ink', 'press', BODY],
  ['graphite', 'paper', TEXT],
  ['graphite', 'sheet', TEXT],
  ['graphite', 'press', TEXT],
  ['spruce', 'paper', TEXT],
  ['spruce', 'sheet', TEXT],
  ['on-spruce', 'spruce', TEXT],
  ['on-spruce', 'spruce-press', TEXT],
  ['ink', 'watch-tint', BODY],
  ['ink', 'over-tint', BODY],
  ['graphite', 'watch-tint', TEXT],
  ['graphite', 'over-tint', TEXT],
  ['edge', 'paper', GRAPHIC],
  ['edge', 'sheet', GRAPHIC],
  ['watch', 'paper', GRAPHIC],
  ['watch', 'watch-tint', GRAPHIC],
  // --over doubles as the error text color, so it must meet the text standard.
  ['over', 'paper', TEXT],
  ['over', 'sheet', TEXT],
  ['over', 'over-tint', GRAPHIC],
  ['on-over', 'over', TEXT],
  ['on-over', 'over-press', TEXT],
  ['spruce', 'press', GRAPHIC],
]

describe('color tokens', () => {
  for (const mode of ['light', 'dark'] as const) {
    describe(`${mode} theme contrast`, () => {
      for (const [fg, bg, min] of pairs) {
        it(`${fg} on ${bg} is at least ${min}:1`, () => {
          const a = colors[fg]?.[mode]
          const b = colors[bg]?.[mode]
          expect(a, `missing token --${fg}`).toBeDefined()
          expect(b, `missing token --${bg}`).toBeDefined()
          expect(contrast(a as string, b as string)).toBeGreaterThanOrEqual(min)
        })
      }
    })
  }

  it('defines the dark theme as soft, not pure black or white', () => {
    expect(colors.paper?.dark).not.toBe('#000000')
    expect(colors.ink?.dark).not.toBe('#ffffff')
  })

  it('does not use a cream or beige page background', () => {
    // Cream and beige sit warm: red clearly above blue. Cool surfaces have blue >= red - 2.
    for (const name of ['paper', 'sheet', 'press']) {
      for (const mode of ['light', 'dark'] as const) {
        const hex = colors[name]?.[mode] as string
        const red = Number.parseInt(hex.slice(1, 3), 16)
        const blue = Number.parseInt(hex.slice(5, 7), 16)
        expect(red - blue, `--${name} (${mode}) looks warm`).toBeLessThan(6)
      }
    }
  })
})

describe('type and spacing tokens', () => {
  const remOf = (name: string) => Number.parseFloat(plain[name] ?? 'NaN')

  it('defines the full type scale in ascending order', () => {
    const steps = ['caption', 'label', 'body', 'lead', 'title-3', 'title-2', 'title-1', 'numeral']
    const sizes = steps.map((s) => remOf(`text-${s}`))
    expect(sizes.every(Number.isFinite)).toBe(true)
    expect([...sizes].sort((a, b) => a - b)).toEqual(sizes)
    expect(sizes[2]).toBe(1) // body is 1rem so it follows the user's font size setting
  })

  it('keeps every scale step between 1.1x and 1.3x of the previous one up to title-1', () => {
    const steps = ['label', 'body', 'lead', 'title-3', 'title-2', 'title-1']
    for (let i = 1; i < steps.length; i++) {
      const ratio = remOf(`text-${steps[i]}`) / remOf(`text-${steps[i - 1]}`)
      expect(ratio).toBeGreaterThan(1.1)
      expect(ratio).toBeLessThan(1.3)
    }
  })

  it('keeps spacing on a 4px grid', () => {
    for (const [name, value] of Object.entries(plain)) {
      if (!name.startsWith('space-') || name === 'space-0') continue
      expect((Number.parseFloat(value) * 16) % 4, name).toBe(0)
    }
  })

  it('meets minimum touch target sizes', () => {
    expect(remOf('target-min') * 16).toBeGreaterThanOrEqual(48)
    expect(remOf('target-primary') * 16).toBeGreaterThanOrEqual(56)
  })

  it('uses Atkinson Hyperlegible for both font roles', () => {
    expect(plain['font-ui']).toContain('Atkinson Hyperlegible Next')
    expect(plain['font-data']).toContain('Atkinson Hyperlegible Mono')
  })

  it('removes animation time when the user prefers reduced motion', () => {
    expect(css).toMatch(/prefers-reduced-motion:\s*reduce[\s\S]*--dur-base:\s*0ms/)
  })
})
