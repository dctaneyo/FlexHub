import { useSyncExternalStore } from 'react'
import { type ResolvedTheme, type ThemePreference, ThemeStore } from './theme'

let store: ThemeStore | undefined

/** One store per page, created on first use in the browser. */
function getStore(): ThemeStore {
  store ??= new ThemeStore({
    storage: window.localStorage,
    root: document.documentElement,
    doc: document,
    matchMedia: window.matchMedia.bind(window),
  })
  return store
}

/** Applies the saved theme as early as possible, before the first render. */
export function initTheme() {
  getStore()
}

export function useTheme(): {
  preference: ThemePreference
  resolved: ResolvedTheme
  setPreference: (next: ThemePreference) => void
} {
  const s = getStore()
  const preference = useSyncExternalStore(s.subscribe, s.getPreference)
  const resolved = useSyncExternalStore(s.subscribe, s.getResolved)
  return { preference, resolved, setPreference: s.setPreference }
}
