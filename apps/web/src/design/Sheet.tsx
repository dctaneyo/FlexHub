import { type PointerEvent, type ReactNode, useId, useRef } from 'react'
import { IconButton } from './IconButton'
import { Modal } from './Modal'
import { Text } from './Text'

export interface SheetProps {
  open: boolean
  title: string
  onClose: () => void
  children: ReactNode
  /** Actions pinned to the bottom, such as Save. */
  footer?: ReactNode
}

/** Pulled down past this share of its height, or flicked down faster than this, it closes. */
const CLOSE_SHARE = 0.25
const CLOSE_SPEED = 0.6 // px per ms
const OUT_MS = 180
const BACK = { duration: 240, easing: 'cubic-bezier(0.34, 1.36, 0.42, 1)' }

/**
 * A panel for editing or choosing without leaving the screen. It rises from the bottom on a
 * phone and sits on the right side of a tablet or desktop.
 *
 * On a phone it has a grab handle at the top, as on iOS: drag the top of the sheet down, or flick
 * it, to send it away. Tapping the handle closes it too, which is how a screen reader closes it.
 * A tablet or desktop keeps the close button.
 */
export function Sheet({ open, title, onClose, children, footer }: SheetProps) {
  const titleId = useId()
  const head = useRef<HTMLElement | null>(null)
  const drag = useRef<{ y: number; t: number; dy: number; moved: boolean; id: number } | null>(null)
  // Set when a drag ends, so the click the browser sends after it is not taken as a tap.
  const dragged = useRef(false)
  const panel = () => head.current?.closest<HTMLElement>('.fx-panel') ?? null
  const phone = () =>
    typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 47.99rem)').matches

  const down = (event: PointerEvent<HTMLElement>) => {
    if (!phone() || event.button !== 0) return
    // The title's own buttons, if any, keep their taps.
    if ((event.target as HTMLElement).closest('button:not(.fx-sheet__grab)')) return
    const d = { y: event.clientY, t: event.timeStamp, dy: 0, moved: false, id: event.pointerId }
    // Followed on the whole window, so a quick pull that leaves the top of the sheet still counts.
    const move = (e: globalThis.PointerEvent) => {
      const el = panel()
      if (!el || e.pointerId !== d.id) return
      const dy = Math.max(0, e.clientY - d.y)
      if (!d.moved && dy < 4) return
      if (!d.moved) {
        d.moved = true
        for (const a of el.getAnimations()) a.cancel()
      }
      d.dy = dy
      d.t = e.timeStamp
      el.style.transform = `translateY(${dy}px)`
    }
    const up = (e: globalThis.PointerEvent) => {
      if (e.pointerId !== d.id) return
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
      const el = panel()
      if (!el || !d.moved) return
      dragged.current = true
      setTimeout(() => {
        dragged.current = false
      }, 0)
      const elapsed = Math.max(1, e.timeStamp - d.t)
      const speed = (e.clientY - d.y - d.dy) / elapsed
      const far = d.dy > el.offsetHeight * CLOSE_SHARE
      if (far || speed > CLOSE_SPEED || (d.dy > 40 && speed > CLOSE_SPEED / 2)) {
        // Slide the rest of the way from where the finger left it, then close with no second
        // slide: the copy that plays the way out starts off the bottom.
        el.dataset.swiped = 'true'
        const done = () => {
          el.style.transform = 'translateY(100%)'
          onClose()
        }
        if (typeof el.animate !== 'function') return done()
        el.animate([{ transform: `translateY(${d.dy}px)` }, { transform: 'translateY(100%)' }], {
          duration: OUT_MS,
          easing: 'cubic-bezier(0.4, 0, 1, 1)',
          fill: 'forwards',
        }).onfinish = done
        return
      }
      // Not far enough: it springs back up.
      el.style.transform = ''
      if (typeof el.animate === 'function')
        el.animate([{ transform: `translateY(${d.dy}px)` }, { transform: 'translateY(0)' }], BACK)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
  }

  return (
    <Modal open={open} onDismiss={onClose} labelledBy={titleId} variant="sheet">
      <header ref={head} className="fx-sheet__header" onPointerDown={down}>
        <button
          type="button"
          className="fx-sheet__grab"
          aria-label="Close"
          onClick={() => {
            if (!dragged.current) onClose()
          }}
        >
          <span />
        </button>
        <Text as="h2" variant="title3" id={titleId} className="fx-sheet__title">
          {title}
        </Text>
        <IconButton className="fx-sheet__close" icon="close" label="Close" onClick={onClose} />
      </header>
      <div className="fx-sheet__body">{children}</div>
      {footer ? <footer className="fx-sheet__footer">{footer}</footer> : null}
    </Modal>
  )
}
