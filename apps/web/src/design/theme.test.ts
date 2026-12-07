// @vitest-environment happy-dom
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { readPreference, resolveTheme, THEME_COLORS, THEME_KEY, ThemeStore } from './theme'

function fakeMedia(initialDark: boolean) {
  let dark = initialDark
  const listeners = new Set<() => void>()
  return {
    matchMedia: (query: string) => ({
      matches: query.includes('dark') ? dark : !dark,
      addEventListener: (_: string, fn: () => void) => listeners.add(fn),
      removeEventListener: (_: string, fn: () => void) => listeners.delete(fn),
    }),
    setDark(next: boolean) {
      dark = next
      for (const fn of listeners) fn()
    },
  }
}

function setup(options: { stored?: string; dark?: boolean } = {}) {
  document.head.innerHTML = `
    <meta name="theme-color" media="(prefers-color-scheme: light)" content="#0e2a25">
    <meta name="theme-color" media="(prefers-color-scheme: dark)" content="#0a1a17">`
  document.documentElement.removeAttribute('data-theme')
  const storage = new Map<string, string>()
  if (options.stored) storage.set(THEME_KEY, options.stored)
  const media = fakeMedia(options.dark ?? false)
  const store = new ThemeStore({
    storage: {
      getItem: (k) => storage.get(k) ?? null,
      setItem: (k, v) => void storage.set(k, v),
      removeItem: (k) => void storage.delete(k),
    },
    root: document.documentElement,
    doc: document,
    matchMedia: media.matchMedia as unknown as typeof window.matchMedia,
  })
  return { store, storage, media }
}

const metas = () => [...document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')]

describe('readPreference', () => {
  it('defaults to auto', () => {
    expect(readPreference({ getItem: () => null })).toBe('auto')
  })

  it('returns a stored light or dark choice', () => {
    expect(readPreference({ getItem: () => 'dark' })).toBe('dark')
    expect(readPreference({ getItem: () => 'light' })).toBe('light')
  })

  it('ignores invalid values and storage errors', () => {
    expect(readPreference({ getItem: () => 'purple' })).toBe('auto')
    expect(
      readPreference({
        getItem: () => {
          throw new Error('blocked')
        },
      }),
    ).toBe('auto')
  })
})

describe('resolveTheme', () => {
  it('follows the device only in auto mode', () => {
    expect(resolveTheme('auto', true)).toBe('dark')
    expect(resolveTheme('auto', false)).toBe('light')
    expect(resolveTheme('light', true)).toBe('light')
    expect(resolveTheme('dark', false)).toBe('dark')
  })
})

describe('ThemeStore', () => {
  beforeEach(() => vi.restoreAllMocks())

  it('starts in auto with no override on the root element', () => {
    const { store } = setup()
    expect(store.getPreference()).toBe('auto')
    expect(document.documentElement.hasAttribute('data-theme')).toBe(false)
  })

  it('applies a stored preference on creation', () => {
    const { store } = setup({ stored: 'dark' })
    expect(store.getPreference()).toBe('dark')
    expect(document.documentElement.dataset.theme).toBe('dark')
  })

  it('sets, stores and applies an explicit choice', () => {
    const { store, storage } = setup()
    store.setPreference('light')
    expect(document.documentElement.dataset.theme).toBe('light')
    expect(storage.get(THEME_KEY)).toBe('light')
  })

  it('returns to device-following mode by clearing the override', () => {
    const { store, storage } = setup({ stored: 'dark' })
    store.setPreference('auto')
    expect(document.documentElement.hasAttribute('data-theme')).toBe(false)
    expect(storage.has(THEME_KEY)).toBe(false)
    expect(store.getPreference()).toBe('auto')
  })

  it('resolves auto from the device setting and tracks changes live', () => {
    const { store, media } = setup({ dark: false })
    expect(store.getResolved()).toBe('light')
    const listener = vi.fn()
    store.subscribe(listener)
    media.setDark(true)
    expect(store.getResolved()).toBe('dark')
    expect(listener).toHaveBeenCalled()
  })

  it('keeps an explicit choice when the device setting changes', () => {
    const { store, media } = setup({ stored: 'light', dark: false })
    media.setDark(true)
    expect(store.getResolved()).toBe('light')
  })

  it('notifies subscribers once per real change', () => {
    const { store } = setup()
    const listener = vi.fn()
    const unsubscribe = store.subscribe(listener)
    store.setPreference('dark')
    store.setPreference('dark')
    expect(listener).toHaveBeenCalledTimes(1)
    unsubscribe()
    store.setPreference('light')
    expect(listener).toHaveBeenCalledTimes(1)
  })

  it('survives storage that throws', () => {
    const store = new ThemeStore({
      storage: {
        getItem: () => {
          throw new Error('blocked')
        },
        setItem: () => {
          throw new Error('blocked')
        },
        removeItem: () => {
          throw new Error('blocked')
        },
      },
      root: document.documentElement,
      doc: document,
      matchMedia: fakeMedia(false).matchMedia as unknown as typeof window.matchMedia,
    })
    expect(() => store.setPreference('dark')).not.toThrow()
    expect(store.getPreference()).toBe('dark')
  })
})

describe('theme-color meta tags', () => {
  it('forces both tags to the chosen theme color for an explicit choice', () => {
    const { store } = setup({ dark: false })
    store.setPreference('dark')
    for (const meta of metas()) {
      expect(meta.content).toBe(THEME_COLORS.dark)
      expect(meta.hasAttribute('media')).toBe(false)
    }
  })

  it('restores the media-based pair in auto mode', () => {
    const { store } = setup()
    store.setPreference('dark')
    store.setPreference('auto')
    const [light, dark] = metas()
    expect(light?.getAttribute('media')).toBe('(prefers-color-scheme: light)')
    expect(light?.content).toBe(THEME_COLORS.light)
    expect(dark?.getAttribute('media')).toBe('(prefers-color-scheme: dark)')
    expect(dark?.content).toBe(THEME_COLORS.dark)
  })
})

describe('THEME_COLORS', () => {
  it('matches the --frame token so the browser chrome blends with the header', () => {
    const css = readFileSync(resolve(import.meta.dirname, 'tokens.css'), 'utf8')
    const match = css.match(/--frame:\s*light-dark\(\s*(#[0-9a-f]{6})\s*,\s*(#[0-9a-f]{6})\s*\)/i)
    expect(match?.[1]).toBe(THEME_COLORS.light)
    expect(match?.[2]).toBe(THEME_COLORS.dark)
  })
})
