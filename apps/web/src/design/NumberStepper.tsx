import { type KeyboardEvent, useId } from 'react'
import { IconButton } from './IconButton'
import './stepper.css'

export interface NumberStepperProps {
  label: string
  value: number
  onChange: (next: number) => void
  min?: number
  max?: number
  step?: number
  disabled?: boolean
}

const clamp = (n: number, min?: number, max?: number) =>
  Math.min(max ?? Number.POSITIVE_INFINITY, Math.max(min ?? Number.NEGATIVE_INFINITY, n))

/** Pick a whole number with large + and - buttons. For a quantity, not for free typing. */
export function NumberStepper({
  label,
  value,
  onChange,
  min,
  max,
  step = 1,
  disabled = false,
}: NumberStepperProps) {
  const labelId = useId()
  const set = (next: number) => {
    const clamped = clamp(next, min, max)
    if (clamped !== value) onChange(clamped)
  }

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (disabled) return
    const actions: Record<string, () => void> = {
      ArrowUp: () => set(value + step),
      ArrowRight: () => set(value + step),
      ArrowDown: () => set(value - step),
      ArrowLeft: () => set(value - step),
      PageUp: () => set(value + step * 10),
      PageDown: () => set(value - step * 10),
      Home: () => min !== undefined && set(min),
      End: () => max !== undefined && set(max),
    }
    const action = actions[event.key]
    if (!action) return
    event.preventDefault()
    action()
  }

  return (
    <div className="fx-stepper">
      <span id={labelId} className="fx-stepper__label">
        {label}
      </span>
      <div className="fx-stepper__row" data-disabled={disabled ? 'true' : undefined}>
        <IconButton
          icon="minus"
          label={`Decrease ${label}`}
          tabIndex={-1}
          disabled={disabled || (min !== undefined && value <= min)}
          onClick={() => set(value - step)}
        />
        <div
          role="spinbutton"
          tabIndex={disabled ? -1 : 0}
          aria-labelledby={labelId}
          aria-valuenow={value}
          aria-valuemin={min}
          aria-valuemax={max}
          aria-disabled={disabled || undefined}
          className="fx-stepper__value"
          onKeyDown={onKeyDown}
        >
          {value}
        </div>
        <IconButton
          icon="plus"
          label={`Increase ${label}`}
          tabIndex={-1}
          disabled={disabled || (max !== undefined && value >= max)}
          onClick={() => set(value + step)}
        />
      </div>
    </div>
  )
}
