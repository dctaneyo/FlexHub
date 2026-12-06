import { type KeyboardEvent, useRef } from 'react'
import { Icon } from './Icon'
import type { IconName } from './icons'
import './picker.css'

export interface ListOption {
  value: string
  label: string
  description?: string
  icon?: IconName
}

export interface OptionListProps {
  label: string
  options: readonly ListOption[]
  /** The current value, shown with a check. */
  value: string | null
  onSelect: (value: string) => void
  /**
   * true: one tab stop that starts on the selected option (a plain picker).
   * false: options are reached with the arrow keys only (a list beside a search field).
   */
  roving?: boolean
  /** Called when ArrowUp is pressed on the first option. */
  onLeaveTop?: () => void
}

/** A listbox of tappable options with arrow-key movement. */
export function OptionList({
  label,
  options,
  value,
  onSelect,
  roving = true,
  onLeaveTop,
}: OptionListProps) {
  const list = useRef<HTMLDivElement | null>(null)
  const anchorIndex = Math.max(
    0,
    options.findIndex((o) => o.value === value),
  )

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const items = list.current?.querySelectorAll<HTMLElement>('[role="option"]')
    if (!items?.length) return
    let next: number | null = null
    if (event.key === 'ArrowDown') next = Math.min(items.length - 1, index + 1)
    else if (event.key === 'ArrowUp') next = index - 1
    else if (event.key === 'Home') next = 0
    else if (event.key === 'End') next = items.length - 1
    if (next === null) return
    event.preventDefault()
    if (next < 0) onLeaveTop?.()
    else items[next]?.focus()
  }

  return (
    <div ref={list} role="listbox" aria-label={label} className="fx-options">
      {options.map((option, index) => {
        const selected = option.value === value
        return (
          <button
            key={option.value}
            type="button"
            role="option"
            aria-selected={selected}
            tabIndex={roving && index === anchorIndex ? 0 : -1}
            data-autofocus={roving && index === anchorIndex ? '' : undefined}
            className="fx-option"
            onClick={() => onSelect(option.value)}
            onKeyDown={(event) => onKeyDown(event, index)}
          >
            {option.icon ? <Icon name={option.icon} size="sm" /> : null}
            <span className="fx-option__text">
              <span className="fx-option__label">{option.label}</span>
              {option.description ? (
                <span className="fx-option__description">{option.description}</span>
              ) : null}
            </span>
            {selected ? <Icon name="check" size="sm" /> : null}
          </button>
        )
      })}
    </div>
  )
}
