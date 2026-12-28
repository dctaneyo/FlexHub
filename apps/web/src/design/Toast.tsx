import { Glass } from '@samasante/liquid-glass'
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { createPortal } from 'react-dom'
import { useSlideOut } from './leave'
import './overlay.css'

export interface ToastOptions {
  message: string
  /** An action such as "Undo". Toasts with an action stay a little longer. */
  actionLabel?: string
  onAction?: () => void
  /** Milliseconds before it disappears. Defaults to 4000, or 5000 with an action. */
  duration?: number
  /** Stays until dismissed or its action is used. For notices that need an answer. */
  persistent?: boolean
}

interface ActiveToast extends ToastOptions {
  id: number
}

interface ToastApi {
  toast: (options: ToastOptions) => void
  dismiss: () => void
}

const ToastContext = createContext<ToastApi | null>(null)

export function useToast(): ToastApi {
  const api = useContext(ToastContext)
  if (!api) throw new Error('useToast must be used inside <ToastProvider>')
  return api
}

/**
 * One message at a time, announced politely and never taking focus. Undo beats a confirm
 * dialog for anything reversible, so toasts carry the action.
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [current, setCurrent] = useState<ActiveToast | null>(null)
  const nextId = useRef(0)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const dismiss = useCallback(() => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = null
    setCurrent(null)
  }, [])

  const toast = useCallback(
    (options: ToastOptions) => {
      if (timer.current) clearTimeout(timer.current)
      nextId.current += 1
      setCurrent({ ...options, id: nextId.current })
      if (!options.persistent) {
        const duration = options.duration ?? (options.actionLabel ? 5000 : 4000)
        timer.current = setTimeout(dismiss, duration)
      }
    },
    [dismiss],
  )

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current)
    },
    [],
  )

  const api = useMemo(() => ({ toast, dismiss }), [toast, dismiss])

  return (
    <ToastContext.Provider value={api}>
      {children}
      {createPortal(
        <div className="fx-toast-region" role="status" aria-live="polite" aria-atomic="true">
          {current ? (
            <ToastCard key={current.id}>
              <span className="fx-toast__message">{current.message}</span>
              {current.actionLabel ? (
                <button
                  type="button"
                  className="fx-toast__action"
                  onClick={() => {
                    // Dismiss first: the action may show its own toast, which must not be erased.
                    const action = current.onAction
                    dismiss()
                    action?.()
                  }}
                >
                  {current.actionLabel}
                </button>
              ) : null}
            </ToastCard>
          ) : null}
        </div>,
        document.body,
      )}
    </ToastContext.Provider>
  )
}
/**
 * One toast: it slides up into place, and slides back down when it goes. It is liquid glass:
 * Chrome and Edge bend the page under it; Safari frosts it, with the same bright rim.
 */
function ToastCard({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement | null>(null)
  // A new toast in its place slides in by itself; only the last one slides away.
  useSlideOut(ref, true, replaced)
  return (
    <div ref={ref} className="fx-toast">
      {/* The library sets its own display inline, so the row layout goes through style. */}
      <Glass className="fx-toast__glass" style={ROW}>
        {children}
      </Glass>
    </div>
  )
}
const ROW = { display: 'flex' } as const

const replaced = (region: HTMLElement) =>
  region.querySelector('.fx-toast:not([data-leaving])') !== null
