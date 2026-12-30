import {
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import { createPortal } from 'react-dom'
import { Icon } from './Icon'
import { IconButton } from './IconButton'
import type { IconName } from './icons'
import { useSlideOut } from './leave'
import { placePopover } from './placePopover'
import './popover.css'

export interface MenuItem {
  label: string
  icon?: IconName
  destructive?: boolean
  /** In red words, without the destructive row's fill: leaving, such as signing out. */
  danger?: boolean
  /** The likeliest choice: shown in the accent color. */
  primary?: boolean
  /** Leave the menu open after this is chosen, for an item that swaps the list. */
  keepOpen?: boolean
  /** For a list of choices: whether this is the current one, shown with a check. */
  checked?: boolean
  onSelect: () => void
}

export interface MenuProps {
  /** Names the trigger for screen readers, for example "Actions for Niah". */
  label: string
  items: readonly MenuItem[]
}

/** A short list of actions behind a "more" button. Anything reversible should offer Undo. */
export function Menu({ label, items }: MenuProps) {
  const [open, setOpen] = useState(false)
  const trigger = useRef<HTMLButtonElement | null>(null)

  const close = () => {
    setOpen(false)
    trigger.current?.focus()
  }

  return (
    <>
      <IconButton
        ref={trigger}
        icon="more"
        label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(true)}
      />
      {open ? <MenuPopover label={label} items={items} anchor={trigger} onClose={close} /> : null}
    </>
  )
}

/** The menu itself, for a trigger that manages its own open state (a tile, a row). */
export function MenuPopover({
  label,
  items,
  anchor,
  onClose,
  header,
  choices = false,
}: {
  /** A drop-down of choices under a field: as wide as the field, no dim, a check by the current. */
  choices?: boolean
  label: string
  items: readonly MenuItem[]
  /** Facts shown above the choices, for the thing the menu is about. Not a choice itself. */
  header?: ReactNode
  anchor: React.RefObject<HTMLButtonElement | null>
  onClose: () => void
}) {
  const menu = useRef<HTMLDivElement | null>(null)
  const scrim = useRef<HTMLDivElement | null>(null)
  useSlideOut(scrim, true)
  const [style, setStyle] = useState<React.CSSProperties>({ top: 0, left: 0, opacity: 0 })

  useLayoutEffect(() => {
    const trigger = anchor.current
    const el = menu.current
    if (!trigger || !el) return
    const a = trigger.getBoundingClientRect()
    if (choices) el.style.minWidth = `${a.width}px`
    const size = { width: el.offsetWidth, height: el.scrollHeight }
    const placed = placePopover({
      anchor: a,
      size,
      viewport: { width: window.innerWidth, height: window.innerHeight },
    })
    // Hidden with opacity (not visibility) while measuring, so it can already take focus.
    setStyle({
      top: placed.top,
      left: placed.left,
      maxHeight: placed.maxHeight,
      minWidth: choices ? a.width : undefined,
      opacity: 1,
    })
  }, [anchor, choices])

  useEffect(() => {
    menu.current?.querySelector<HTMLElement>('[aria-checked="true"], [role^="menuitem"]')?.focus()
  }, [])

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const nodes = [...(menu.current?.querySelectorAll<HTMLElement>('[role^="menuitem"]') ?? [])]
    const index = nodes.indexOf(document.activeElement as HTMLElement)
    let next: number | null = null
    if (event.key === 'ArrowDown') next = (index + 1) % nodes.length
    else if (event.key === 'ArrowUp') next = (index - 1 + nodes.length) % nodes.length
    else if (event.key === 'Home') next = 0
    else if (event.key === 'End') next = nodes.length - 1
    else if (event.key === 'Escape') {
      event.preventDefault()
      onClose()
      return
    } else if (event.key === 'Tab') {
      event.preventDefault()
      onClose()
      return
    }
    if (next === null) return
    event.preventDefault()
    nodes[next]?.focus()
  }

  return createPortal(
    // biome-ignore lint/a11y/noStaticElementInteractions: tap-away backdrop; keyboard users close the menu with Escape
    <div
      ref={scrim}
      role="presentation"
      className="fx-popover-scrim"
      data-choices={choices ? 'true' : undefined}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div
        ref={menu}
        role="menu"
        aria-label={label}
        className="fx-menu"
        style={style}
        onKeyDown={onKeyDown}
      >
        {header}
        {items.map((item) => (
          // biome-ignore lint/a11y/useAriaPropsSupportedByRole: the role is menuitemradio whenever aria-checked is set
          <button
            key={item.label}
            type="button"
            role={item.checked === undefined ? 'menuitem' : 'menuitemradio'}
            aria-checked={item.checked}
            tabIndex={-1}
            data-destructive={item.destructive ? 'true' : undefined}
            data-danger={item.danger ? 'true' : undefined}
            data-primary={item.primary ? 'true' : undefined}
            className="fx-menu__item"
            onClick={() => {
              item.onSelect()
              if (!item.keepOpen) onClose()
            }}
          >
            {item.checked !== undefined ? (
              <span className="fx-menu__check" aria-hidden="true">
                {item.checked ? <Icon name="check" size="sm" /> : null}
              </span>
            ) : item.icon ? (
              <Icon name={item.icon} size="sm" />
            ) : null}
            {item.label}
          </button>
        ))}
      </div>
    </div>,
    document.body,
  )
}
