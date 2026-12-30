import { type ReactNode, type RefObject, useEffect, useLayoutEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import './dock.css'

/** How much of the bottom of the window the on-screen keyboard covers. iOS does not move fixed
    things above it, so the dock is told, and so is the page, which needs that much more room to
    scroll the last line clear. */
function useKeyboardInset(dock: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const view = window.visualViewport
    const el = dock.current
    if (!view || !el) return
    const root = document.documentElement.style
    const place = () => {
      const inset = Math.max(0, window.innerHeight - view.height - view.offsetTop)
      root.setProperty('--kb', `${Math.round(inset)}px`)
      el.dataset.keyboard = inset > 80 ? 'true' : 'false'
    }
    place()
    view.addEventListener('resize', place)
    view.addEventListener('scroll', place)
    return () => {
      view.removeEventListener('resize', place)
      view.removeEventListener('scroll', place)
      root.removeProperty('--kb')
    }
  }, [dock])
}

/**
 * The note toolbar's place while a line has the cursor: on the keyboard, or along the bottom of
 * the window where there is none. The notes leave room for it, so none are hidden behind it.
 */
export function NoteDock({ children }: { children: ReactNode }) {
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
    <section ref={dock} className="fx-notedock" aria-label="Note tools">
      {children}
    </section>,
    document.getElementById('root') ?? document.body,
  )
}
