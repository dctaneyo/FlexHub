import { useId } from 'react'
import { useRadioKeys } from './useRadioKeys'
import './radio.css'

export interface RadioOption<T extends string> {
  value: T
  label: string
  description?: string
}

export interface RadioGroupProps<T extends string> {
  /** Visible group label, also the accessible name. */
  label: string
  options: ReadonlyArray<RadioOption<T>>
  value: T
  onChange: (next: T) => void
}

/** Choose one of several options that benefit from being listed with descriptions. */
export function RadioGroup<T extends string>({
  label,
  options,
  value,
  onChange,
}: RadioGroupProps<T>) {
  const labelId = useId()
  const { register, onKeyDown } = useRadioKeys(options.length, (index) => {
    const option = options[index]
    if (option) onChange(option.value)
  })

  return (
    <div role="radiogroup" aria-labelledby={labelId} className="fx-radio-group">
      <span id={labelId} className="fx-radio-group__label">
        {label}
      </span>
      {options.map((option, index) => {
        const selected = option.value === value
        return (
          <button
            key={option.value}
            ref={register(index)}
            type="button"
            role="radio"
            aria-checked={selected}
            tabIndex={selected ? 0 : -1}
            className="fx-radio"
            onClick={() => onChange(option.value)}
            onKeyDown={(event) => onKeyDown(event, index)}
          >
            <span className="fx-radio__dot" aria-hidden="true" />
            <span className="fx-radio__text">
              <span>{option.label}</span>
              {option.description ? (
                <span className="fx-radio__description">{option.description}</span>
              ) : null}
            </span>
          </button>
        )
      })}
    </div>
  )
}
