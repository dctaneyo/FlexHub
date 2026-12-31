import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { lintPaths, lintSource } from './lint.ts'

const ids = (file: string, text: string) => lintSource(file, text).map((v) => v.rule)

describe('CSS rules', () => {
  it('allows hard-edged stripes but not soft gradients', () => {
    expect(
      ids(
        'a.css',
        '.x { background: repeating-linear-gradient(135deg, red 0 8px, blue 8px 16px); }',
      ),
    ).not.toContain('no-gradient')
    expect(ids('a.css', '.x { background: repeating-radial-gradient(red, blue); }')).toContain(
      'no-gradient',
    )
  })
  it('allows glass, gradients, blur and shadows only as tokens', () => {
    expect(ids('a.css', '.x { backdrop-filter: blur(8px); }')).toContain('glass-from-tokens')
    expect(ids('a.css', '.x { backdrop-filter: var(--glass-blur); }')).toEqual([])
    expect(ids('a.css', '.x { background: linear-gradient(red, blue); }')).toContain('no-gradient')
    expect(ids('a.css', '.x { background: radial-gradient(red, blue); }')).toContain('no-gradient')
    expect(ids('a.css', '.x { filter: blur(4px); }')).toContain('no-blur')
    expect(ids('a.css', '.x { box-shadow: 0 0 12px var(--spruce); }')).toContain('no-shadow')
    expect(ids('a.css', '.x { box-shadow: var(--glass-shadow); }')).toEqual([])
    expect(ids('a.css', '.x { text-shadow: 0 0 4px red; }')).toContain('no-shadow')
    expect(ids('a.css', '.x { filter: drop-shadow(0 0 4px red); }')).toContain('no-shadow')
    expect(
      ids(
        'tokens.css',
        ':root { --glass-fill: linear-gradient(white, white); --glass-blur: blur(20px); --glass-shadow: 0 1px 0 white; }',
      ),
    ).not.toContain('no-gradient')
    expect(ids('a.tsx', '<div style={{ backdropFilter: "blur(2px)" }} />')).toEqual([])
    expect(ids('a.tsx', '<div style="backdrop-filter: blur(2px)" />')).toContain(
      'glass-from-tokens',
    )
  })
  it('allows box-shadow: none', () => {
    expect(ids('a.css', '.x { box-shadow: none; }')).toEqual([])
  })

  it('rejects hover states but allows other pseudo-classes', () => {
    expect(ids('a.css', '.x:hover { color: var(--ink); }')).toContain('no-hover')
    expect(ids('a.css', '.x:active, .x:focus-visible { color: var(--ink); }')).toEqual([])
  })

  it('rejects side-stripe accents but allows 1px hairlines', () => {
    expect(ids('a.css', '.x { border-left: 4px solid var(--spruce); }')).toContain('no-side-stripe')
    expect(ids('a.css', '.x { border-inline-start: 0.25rem solid var(--spruce); }')).toContain(
      'no-side-stripe',
    )
    expect(ids('a.css', '.x { border-right-width: 3px; }')).toContain('no-side-stripe')
    expect(ids('a.css', '.x { border-left: 1px solid var(--rule); }')).toEqual([])
    expect(ids('a.css', '.x { border-left: var(--hairline) solid var(--rule); }')).toEqual([])
  })

  it('rejects raw colors outside tokens.css', () => {
    expect(ids('a.css', '.x { color: #ff0000; }')).toContain('no-raw-color')
    expect(ids('a.css', '.x { color: rgb(0 0 0); }')).toContain('no-raw-color')
    expect(ids('a.css', '.x { color: oklch(60% 0.1 200); }')).toContain('no-raw-color')
    expect(ids('a.css', '.x { color: var(--ink); background: transparent; }')).toEqual([])
    expect(ids('a.css', '#root { margin: 0; }')).toEqual([])
    expect(ids('tokens.css', ':root { --ink: light-dark(#131C1A, #E6ECEA); }')).toEqual([])
  })

  it('requires font sizes to come from the type scale', () => {
    expect(ids('a.css', '.x { font-size: 15px; }')).toContain('font-size-token')
    expect(ids('a.css', '.x { font-size: 1.1rem; }')).toContain('font-size-token')
    expect(ids('a.css', '.x { font: 16px sans-serif; }')).toContain('font-size-token')
    expect(ids('a.css', '.x { font-size: var(--text-body); }')).toEqual([])
    expect(ids('a.css', '.x { font-size: inherit; }')).toEqual([])
  })

  it('requires font families to come from tokens', () => {
    expect(ids('a.css', '.x { font-family: system-ui, sans-serif; }')).toContain(
      'font-family-token',
    )
    expect(ids('a.css', '.x { font-family: Inter; }')).toContain('font-family-token')
    expect(ids('a.css', '.x { font-family: var(--font-ui); }')).toEqual([])
  })

  it('rejects default or system font stacks in the token file', () => {
    expect(ids('tokens.css', ':root { --font-ui: system-ui, sans-serif; }')).toContain(
      'font-stack-not-default',
    )
    expect(ids('tokens.css', ":root { --font-ui: 'Inter', sans-serif; }")).toContain(
      'font-stack-not-default',
    )
    expect(
      ids('tokens.css', ":root { --font-ui: 'Atkinson Hyperlegible Next Variable', sans-serif; }"),
    ).toEqual([])
  })

  it('requires radii from tokens and keeps the fully round radius to the switch and radio', () => {
    expect(ids('a.css', '.x { border-radius: 12px; }')).toContain('radius-token')
    expect(ids('a.css', '.x { border-radius: 9999px; }')).toContain('radius-token')
    expect(ids('a.css', '.x { border-radius: var(--radius-control); }')).toEqual([])
    expect(ids('a.css', '.x { border-radius: 0; }')).toEqual([])
    expect(ids('card.css', '.x { border-radius: var(--radius-round); }')).toContain(
      'radius-round-scope',
    )
    expect(ids('switch.css', '.x { border-radius: var(--radius-round); }')).toEqual([])
    expect(ids('radio.css', '.x { border-radius: var(--radius-round); }')).toEqual([])
    expect(ids('pill.css', '.x { border-radius: var(--radius-round); }')).toEqual([])
  })
})

describe('TSX and HTML rules', () => {
  it('rejects native popup and form primitives', () => {
    expect(ids('a.tsx', 'const a = <select><option>1</option></select>')).toContain(
      'no-native-primitive',
    )
    expect(ids('a.tsx', 'const a = <dialog open />')).toContain('no-native-primitive')
    expect(ids('a.tsx', 'const a = <input type="date" />')).toContain('no-native-primitive')
    expect(ids('a.tsx', 'const a = <input type="time" />')).toContain('no-native-primitive')
    expect(ids('a.tsx', 'const a = <input type="checkbox" />')).toContain('no-native-primitive')
    expect(ids('a.tsx', 'const a = <details><summary>x</summary></details>')).toContain(
      'no-native-primitive',
    )
  })

  it('allows text and file inputs', () => {
    expect(ids('a.tsx', 'const a = <input type="text" />')).toEqual([])
    expect(ids('a.tsx', 'const a = <input type="file" accept="image/*" />')).toEqual([])
  })

  it('rejects browser dialogs but not look-alike names', () => {
    expect(ids('a.ts', 'if (confirm("sure?")) go()')).toContain('no-browser-dialog')
    expect(ids('a.ts', 'window.alert("hi")')).toContain('no-browser-dialog')
    expect(ids('a.ts', 'prompt("name")')).toContain('no-browser-dialog')
    expect(ids('a.ts', 'onConfirm(); confirmDelete(); dialog.confirm()')).toEqual([])
  })

  it('rejects emoji', () => {
    expect(ids('a.tsx', 'const a = <p>Done \u{1F389}</p>')).toContain('no-emoji')
    expect(ids('a.ts', "const s = '\u2705 ok'")).toContain('no-emoji')
    expect(ids('a.tsx', 'const a = <p>Break \u2192 Meal \u00B7 10:15a</p>')).toEqual([])
  })

  it('rejects hover handlers and native tooltips', () => {
    expect(ids('a.tsx', 'const a = <div onMouseEnter={f} />')).toContain('no-hover')
    expect(ids('a.tsx', 'const a = <div onPointerOver={f} />')).toContain('no-hover')
    expect(ids('a.tsx', 'const a = <button title="Delete">x</button>')).toContain(
      'no-native-tooltip',
    )
    expect(ids('a.tsx', 'const a = <svg><title>Icon</title></svg>')).toEqual([])
  })

  it('applies gradient and emoji rules to HTML too', () => {
    expect(ids('index.html', '<div style="background: linear-gradient(red, blue)">')).toContain(
      'no-gradient',
    )
  })
})

describe('reporting', () => {
  it('ignores matches inside comments', () => {
    expect(ids('a.css', '/* .x:hover { box-shadow: 0 0 4px red } */\n.y { margin: 0 }')).toEqual([])
    expect(ids('a.ts', '// confirm("x") and <select>\nconst a = 1')).toEqual([])
    expect(ids('a.ts', '/* <dialog> */ const a = 1')).toEqual([])
  })

  it('does not treat URLs as comments', () => {
    expect(ids('a.ts', "const u = 'https://x.test'; confirm('x')")).toContain('no-browser-dialog')
  })

  it('reports file, 1-based line number and a message', () => {
    const [violation] = lintSource('a.css', '.a { margin: 0 }\n\n.b:hover { margin: 0 }')
    expect(violation).toMatchObject({ file: 'a.css', line: 3, rule: 'no-hover' })
    expect(violation?.message.length).toBeGreaterThan(10)
  })

  it('ignores file types it does not know', () => {
    expect(ids('notes.md', 'confirm("x") :hover linear-gradient(')).toEqual([])
  })
})

describe('repository', () => {
  it('has no violations in the web app sources', async () => {
    const root = resolve(import.meta.dirname, '../../..')
    expect(await lintPaths(root)).toEqual([])
  })
})

describe('spacing', () => {
  const css = (text: string) => ids('team.css', text)

  it('takes the scale, tokens, safe-area insets and sums of them', () => {
    expect(css('.a { padding: var(--space-4) 0; }')).toEqual([])
    expect(css('.a { padding: var(--pane-pad); gap: var(--stack-gap); }')).toEqual([])
    expect(css('.a { margin: auto; gap: var(--seam); }')).toEqual([])
    expect(css('.a { padding: calc(var(--space-3) + env(safe-area-inset-bottom)); }')).toEqual([])
    expect(css('.a { padding-left: calc(var(--space-1) + var(--space-6) * 2); }')).toEqual([])
    expect(css('.a { bottom: 7px; width: 13.5rem; }')).toEqual([])
  })

  it('rejects a length of its own', () => {
    for (const bad of [
      '.a { padding: 7px; }',
      '.a { gap: 0.7rem; }',
      '.a { margin-top: 1.875rem; }',
      '.a { padding: var(--space-4) 13px; }',
      '.a { padding: calc(var(--space-4) + 6px); }',
    ])
      expect(css(bad)).toEqual(['spacing-tokens'])
  })

  it('allows a listed piece of geometry, and only in its own file', () => {
    expect(ids('switch.css', '.a { margin-top: -0.9375rem; }')).toEqual([])
    expect(css('.a { margin-top: -0.9375rem; }')).toEqual(['spacing-tokens'])
  })
})
