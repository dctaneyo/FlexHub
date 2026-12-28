import { useSyncExternalStore } from 'react'
/**
 * Which kind of screen this is, by width: a phone (under 48rem), a tablet held upright (48 to 64rem)
 * or a wide screen (64rem and over, which is a tablet held sideways and a desktop). How it is
 * touched is a separate question: see the `pointer` media query in CSS.
 */
export type Layout = 'phone' | 'tablet' | 'wide'
const QUERIES = ['(min-width: 48rem)', '(min-width: 64rem)'] as const
function read(): Layout {
  if (typeof window === 'undefined' || !window.matchMedia) return 'phone'
  const [tablet, wide] = QUERIES.map((q) => window.matchMedia(q).matches)
  return wide ? 'wide' : tablet ? 'tablet' : 'phone'
}
function subscribe(listener: () => void): () => void {
  if (typeof window === 'undefined' || !window.matchMedia) return () => {}
  const lists = QUERIES.map((q) => window.matchMedia(q))
  for (const l of lists) l.addEventListener('change', listener)
  return () => {
    for (const l of lists) l.removeEventListener('change', listener)
  }
}
export function useLayout(): Layout {
  return useSyncExternalStore(subscribe, read, () => 'phone')
}

const DESKTOP = '(min-width: 64rem) and (pointer: fine)'

function readDesktop(): boolean {
  return typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia(DESKTOP).matches
}

function subscribeDesktop(listener: () => void): () => void {
  if (typeof window === 'undefined' || !window.matchMedia) return () => {}
  const list = window.matchMedia(DESKTOP)
  list.addEventListener('change', listener)
  return () => list.removeEventListener('change', listener)
}

/** A wide window with a mouse or trackpad: a computer, not a tablet held sideways. */
export function useDesktop(): boolean {
  return useSyncExternalStore(subscribeDesktop, readDesktop, () => false)
}
