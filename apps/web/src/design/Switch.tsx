import type { ReactNode } from 'react'
import './switch.css'

export interface SwitchProps {
  label: ReactNode
  checked: boolean
  onChange: (next: boolean) => void
  disabled?: boolean
}

/** An on/off setting that takes effect immediately. */
export function Switch({ label, checked, onChange, disabled = false }: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      className="fx-switch"
      onClick={() => onChange(!checked)}
    >
      <span className="fx-switch__label">{label}</span>
      <span className="fx-switch__track" aria-hidden="true">
        <span className="fx-switch__knob" />
      </span>
    </button>
  )
}
