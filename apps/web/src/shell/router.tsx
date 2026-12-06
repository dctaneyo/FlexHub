import {
  type AnchorHTMLAttributes,
  createContext,
  type MouseEvent,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react'
import type { IconName } from '../design/icons'

export interface Tab {
  path: string
  label: string
  icon: IconName
}

/** The four screens, in the order they appear in the navigation. */
export const TABS: readonly Tab[] = [
  { path: '/schedule', label: 'Schedule', icon: 'schedule' },
  { path: '/batches', label: 'Batches', icon: 'batches' },
  { path: '/notes', label: 'Notes', icon: 'notes' },
  { path: '/team', label: 'Team', icon: 'team' },
]

/** Drops the query, hash and trailing slashes so paths compare cleanly. */
export function normalizePath(input: string): string {
  const bare = input.split('#')[0]?.split('?')[0] ?? ''
  const trimmed = bare.replace(/\/+$/, '')
  return trimmed === '' ? '/' : trimmed
}

/** The tab a path belongs to, including paths nested below it (/schedule/2026-11-30). */
export function tabFor(path: string): Tab | null {
  return TABS.find((tab) => path === tab.path || path.startsWith(`${tab.path}/`)) ?? null
}

interface Router {
  path: string
  navigate: (to: string, options?: { replace?: boolean }) => void
}

const RouterContext = createContext<Router | null>(null)

export function useRouter(): Router {
  const router = useContext(RouterContext)
  if (!router) throw new Error('useRouter must be used inside <RouterProvider>')
  return router
}

/** Small client-side router: the address bar is the source of truth. */
export function RouterProvider({ children }: { children: ReactNode }) {
  const [path, setPath] = useState(() => normalizePath(window.location.pathname))

  useEffect(() => {
    const onPop = () => setPath(normalizePath(window.location.pathname))
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  const navigate = useCallback((to: string, options?: { replace?: boolean }) => {
    if (options?.replace) window.history.replaceState(null, '', to)
    else window.history.pushState(null, '', to)
    setPath(normalizePath(to))
    window.scrollTo(0, 0)
    // The app scrolls inside its content area, so a new screen must start at the top of that.
    document.getElementById('main')?.scrollTo({ top: 0 })
  }, [])

  const value = useMemo(() => ({ path, navigate }), [path, navigate])
  return <RouterContext.Provider value={value}>{children}</RouterContext.Provider>
}

export interface LinkProps extends Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> {
  href: string
  /** exact: current only on this path. prefix: also current on paths below it. */
  match?: 'exact' | 'prefix'
}

/** A real link that changes screens without reloading the page. */
export function Link({ href, match = 'exact', onClick, children, ...rest }: LinkProps) {
  const { path, navigate } = useRouter()
  const target = normalizePath(href)
  const current =
    match === 'prefix' ? path === target || path.startsWith(`${target}/`) : path === target

  const handleClick = (event: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(event)
    if (event.defaultPrevented) return
    // Leave modified clicks, other buttons and new-tab links to the browser.
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
      return
    if (rest.target && rest.target !== '_self') return
    event.preventDefault()
    navigate(href)
  }

  return (
    <a {...rest} href={href} aria-current={current ? 'page' : undefined} onClick={handleClick}>
      {children}
    </a>
  )
}
