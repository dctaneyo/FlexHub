import { type ReactNode, useId } from 'react'
import './switch.css'

export interface SwitchProps {
  label: ReactNode
  checked: boolean
  onChange: (next: boolean) => void
  disabled?: boolean
}

/**
 * An on/off setting that takes effect immediately. Pressed, the knob swells into clear glass;
 * it slides across with a little overshoot and settles back to white.
 */
export function Switch({ label, checked, onChange, disabled = false }: SwitchProps) {
  const id = useId()
  return (
    <div className="fx-switch" data-disabled={disabled ? 'true' : undefined}>
      {/* Tapping the words reaches the switch, so they toggle it with the same animation. */}
      <label htmlFor={id} className="fx-switch__label">
        {label}
      </label>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        className="fx-switch__plain"
        onClick={() => onChange(!checked)}
      >
        <span className="fx-switch__knob" />
      </button>
    </div>
  )
}
