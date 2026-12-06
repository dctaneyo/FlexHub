import type { ReactNode } from 'react'
import { Icon } from './Icon'
import './checkbox.css'

export interface CheckboxProps {
  label: ReactNode
  /** true, false, or 'mixed' for a partly selected group. */
  checked: boolean | 'mixed'
  onChange: (next: boolean) => void
  disabled?: boolean
}

export function Checkbox({ label, checked, onChange, disabled = false }: CheckboxProps) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      disabled={disabled}
      className="fx-checkbox"
      onClick={() => onChange(checked !== true)}
    >
      <span className="fx-checkbox__box" aria-hidden="true">
        {checked === 'mixed' ? <Icon name="minus" size="sm" /> : null}
        {checked === true ? <Icon name="check" size="sm" /> : null}
      </span>
      <span className="fx-checkbox__label">{label}</span>
    </button>
  )
}
