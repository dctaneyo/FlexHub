import { type ReactNode, type Ref, useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { cx } from './cx'
import { useSlideOut } from './leave'
import './overlay.css'

/** The id of the element that holds the app. It is made inert while a modal is open. */
export const APP_ROOT_ID = 'root'

const FOCUSABLE = [
  'a[href]',
  'button:not(:disabled)',
  'input:not(:disabled)',
  'textarea:not(:disabled)',
  '[role="spinbutton"]:not([aria-disabled="true"])',
  '[tabindex]:not([tabindex="-1"])',
].join(',')

// Every open modal, oldest first. Only the last one reacts to Escape and Tab.
const stack: symbol[] = []
let savedOverflow = ''

function lockPage() {
  const root = document.getElementById(APP_ROOT_ID)
  if (stack.length === 1) {
    savedOverflow = document.documentElement.style.overflow
    document.documentElement.style.overflow = 'hidden'
    root?.setAttribute('inert', '')
  }
}

function unlockPage() {
  if (stack.length === 0) {
    document.documentElement.style.overflow = savedOverflow
    document.getElementById(APP_ROOT_ID)?.removeAttribute('inert')
  }
}

export interface ModalProps {
  open: boolean
  /** Called for Escape and for a tap on the scrim. */
  onDismiss: () => void
  role?: 'dialog' | 'alertdialog'
  labelledBy: string
  describedBy?: string
  /** Visual layout: a bottom/side sheet or a centered dialog. */
  variant: 'sheet' | 'dialog'
  children: ReactNode
  className?: string
  panelRef?: Ref<HTMLDivElement>
}

/**
 * The behavior every overlay shares: it renders above the app, traps focus, locks page
 * scroll, hides the page from assistive tech, and gives focus back when it closes.
 * Focus starts on an element marked `data-autofocus`, otherwise on the panel itself.
 */
export function Modal({
  open,
  onDismiss,
  role = 'dialog',
  labelledBy,
  describedBy,
  variant,
  children,
  className,
  panelRef,
}: ModalProps) {
  const panel = useRef<HTMLDivElement | null>(null)
  const dismiss = useRef(onDismiss)
  dismiss.current = onDismiss
  const pressStartedOnScrim = useRef(false)
  const scrim = useRef<HTMLDivElement | null>(null)
  useSlideOut(scrim, open)

  useEffect(() => {
    if (!open) return
    const id = Symbol('modal')
    const opener = document.activeElement as HTMLElement | null
    stack.push(id)
    lockPage()

    const el = panel.current
    // On a touch screen a text field is never focused for you: that would raise the keyboard
    // over the sheet before anyone asked to type. The panel takes focus instead.
    const marked = el?.querySelector<HTMLElement>('[data-autofocus]') ?? null
    const typing = marked?.matches('input, textarea, [contenteditable="true"]') ?? false
    const touch =
      typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches
    const target = marked && !(typing && touch) ? marked : el
    target?.focus()

    const onKeyDown = (event: KeyboardEvent) => {
      if (stack[stack.length - 1] !== id) return
      if (event.key === 'Escape') {
        event.preventDefault()
        dismiss.current()
        return
      }
      if (event.key !== 'Tab' || !el) return
      // Only what is shown: the sheet's grab handle is hidden on a wider screen.
      const stops = [...el.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
        (stop) => stop.getClientRects().length > 0,
      )
      const first = stops[0]
      const last = stops[stops.length - 1]
      if (!first || !last) {
        event.preventDefault()
        el.focus()
        return
      }
      const active = document.activeElement
      if (event.shiftKey && (active === first || active === el)) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && active === last) {
        event.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKeyDown)

    return () => {
      document.removeEventListener('keydown', onKeyDown)
      const index = stack.indexOf(id)
      if (index >= 0) stack.splice(index, 1)
      unlockPage()
      if (opener && document.contains(opener)) opener.focus()
    }
  }, [open])

  if (!open) return null

  const dialogProps = {
    role,
    'aria-modal': true,
    'aria-labelledby': labelledBy,
    'aria-describedby': describedBy,
  }

  return createPortal(
    // biome-ignore lint/a11y/noStaticElementInteractions: tap-away backdrop; keyboard users close with Escape
    <div
      ref={scrim}
      role="presentation"
      className="fx-scrim"
      data-variant={variant}
      onPointerDown={(event) => {
        pressStartedOnScrim.current = event.target === event.currentTarget
      }}
      onClick={(event) => {
        const direct = event.target === event.currentTarget
        if (direct && pressStartedOnScrim.current) dismiss.current()
        pressStartedOnScrim.current = false
      }}
    >
      <div
        ref={(node) => {
          panel.current = node
          if (typeof panelRef === 'function') panelRef(node)
          else if (panelRef) (panelRef as { current: HTMLDivElement | null }).current = node
        }}
        {...dialogProps}
        tabIndex={-1}
        className={cx('fx-panel', className)}
        data-variant={variant}
      >
        {children}
      </div>
    </div>,
    document.body,
  )
}
