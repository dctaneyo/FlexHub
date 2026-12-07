export type ThemePreference = 'auto' | 'light' | 'dark'
export type ResolvedTheme = 'light' | 'dark'

export const THEME_KEY = 'flexhub.theme'

/** Must match the --frame token in tokens.css (a test enforces this): the bar above the header is the frame. */
export const THEME_COLORS: Record<ResolvedTheme, string> = {
  light: '#0e2a25',
  dark: '#0a1a17',
}

const DARK_QUERY = '(prefers-color-scheme: dark)'

type ReadableStorage = Pick<Storage, 'getItem'>
type WritableStorage = ReadableStorage & Pick<Storage, 'setItem' | 'removeItem'>

export function readPreference(storage: ReadableStorage): ThemePreference {
  try {
    const value = storage.getItem(THEME_KEY)
    return value === 'light' || value === 'dark' ? value : 'auto'
  } catch {
    return 'auto'
  }
}

export function resolveTheme(preference: ThemePreference, deviceIsDark: boolean): ResolvedTheme {
  if (preference === 'auto') return deviceIsDark ? 'dark' : 'light'
  return preference
}

/**
 * Keeps the browser chrome (status bar, address bar) the same color as the page.
 * Auto mode uses a media-based pair so it follows the device before any script runs.
 * An explicit choice forces both tags to the chosen color.
 */
function syncThemeColor(doc: Document, preference: ThemePreference) {
  const tags = [...doc.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')]
  const modes: ResolvedTheme[] = ['light', 'dark']
  tags.forEach((tag, index) => {
    const mode = modes[index]
    if (!mode) return
    if (preference === 'auto') {
      tag.setAttribute('media', `(prefers-color-scheme: ${mode})`)
      tag.content = THEME_COLORS[mode]
    } else {
      tag.removeAttribute('media')
      tag.content = THEME_COLORS[preference]
    }
  })
}

export interface ThemeStoreOptions {
  storage: WritableStorage
  root: HTMLElement
  doc: Document
  matchMedia: typeof window.matchMedia
}

/** Holds the theme choice for this device. Designed for useSyncExternalStore. */
export class ThemeStore {
  private preference: ThemePreference
  private deviceIsDark: boolean
  private readonly listeners = new Set<() => void>()

  constructor(private readonly options: ThemeStoreOptions) {
    const query = options.matchMedia(DARK_QUERY)
    this.deviceIsDark = query.matches
    this.preference = readPreference(options.storage)
    query.addEventListener('change', () => {
      this.deviceIsDark = options.matchMedia(DARK_QUERY).matches
      this.emit()
    })
    this.apply()
  }

  getPreference = (): ThemePreference => this.preference

  getResolved = (): ResolvedTheme => resolveTheme(this.preference, this.deviceIsDark)

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  setPreference = (next: ThemePreference): void => {
    if (next === this.preference) return
    this.preference = next
    try {
      if (next === 'auto') this.options.storage.removeItem(THEME_KEY)
      else this.options.storage.setItem(THEME_KEY, next)
    } catch {
      // Storage can be blocked (private mode). The choice still applies for this session.
    }
    this.apply()
    this.emit()
  }

  private apply() {
    const { root, doc } = this.options
    if (this.preference === 'auto') root.removeAttribute('data-theme')
    else root.dataset.theme = this.preference
    syncThemeColor(doc, this.preference)
  }

  private emit() {
    for (const listener of this.listeners) listener()
  }
}
