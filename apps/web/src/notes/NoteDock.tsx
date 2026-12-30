import { type ReactNode, type RefObject, useEffect, useLayoutEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import './dock.css'

/** How much of the bottom of the window the on-screen keyboard covers. iOS does not move fixed
    things above it, so the dock is told. */
function useKeyboardInset(dock: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const view = window.visualViewport
    const el = dock.current
    if (!view || !el) return
    const place = () => {
      const inset = Math.max(0, window.innerHeight - view.height - view.offsetTop)
      el.style.setProperty('--kb', `${Math.round(inset)}px`)
      el.dataset.keyboard = inset > 80 ? 'true' : 'false'
    }
    place()
    view.addEventListener('resize', place)
    view.addEventListener('scroll', place)
    return () => {
      view.removeEventListener('resize', place)
      view.removeEventListener('scroll', place)
    }
  }, [dock])
}

/**
 * Where the note line sits on a phone or tablet: a bar at the bottom that opens into the composer
 * above the keyboard. The notes leave room for it, so none are hidden behind it.
 */
export function NoteDock({ open, children }: { open: boolean; children: ReactNode }) {
  const dock = useRef<HTMLElement>(null)
  useKeyboardInset(dock)
  useLayoutEffect(() => {
    const el = dock.current
    if (!el) return
    const root = document.documentElement.style
    const measure = () => root.setProperty('--note-dock-h', `${el.offsetHeight}px`)
    measure()
    const watch = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
    watch?.observe(el)
    return () => {
      watch?.disconnect()
      root.removeProperty('--note-dock-h')
    }
  }, [])
  // Inside the app's root, so an open sheet puts it out of reach with everything else.
  return createPortal(
    <section
      ref={dock}
      className="fx-notedock"
      aria-label="Quick note"
      data-open={open ? 'true' : undefined}
    >
      {children}
    </section>,
    document.getElementById('root') ?? document.body,
  )
}
