import { cx } from './cx'
import './choice.css'
import { useRadioKeys } from './useRadioKeys'

export interface ChoiceGridProps<T extends string> {
  /** Accessible name for the group, for example "Start hour". */
  label: string
  options: ReadonlyArray<{ value: T; label: string }>
  value: T | null
  onChange: (next: T) => void
  /** How many choices sit in a row. */
  columns?: number
  className?: string
}

/**
 * Pick one of a few choices with a single tap each, laid out as a grid. For quick answers like an
 * hour or a count, where a scrubber or a stepper would take many taps.
 */
export function ChoiceGrid<T extends string>({
  label,
  options,
  value,
  onChange,
  columns = 4,
  className,
}: ChoiceGridProps<T>) {
  const { register, onKeyDown } = useRadioKeys(options.length, (index) => {
    const option = options[index]
    if (option) onChange(option.value)
  })
  // With nothing chosen yet, the first choice is the one a keyboard lands on.
  const stop = options.findIndex((o) => o.value === value)
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cx('fx-choices', className)}
      style={{ '--columns': columns } as React.CSSProperties}
    >
      {options.map((option, index) => {
        const selected = option.value === value
        return (
          <button
            key={option.value}
            ref={register(index)}
            type="button"
            role="radio"
            aria-checked={selected}
            tabIndex={selected || (stop === -1 && index === 0) ? 0 : -1}
            className="fx-choices__option"
            onClick={() => onChange(option.value)}
            onKeyDown={(event) => onKeyDown(event, index)}
          >
            {option.label}
          </button>
        )
      })}
    </div>
  )
}
