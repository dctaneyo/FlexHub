import { cx } from './cx'
import { GlassChoiceLens } from './glass/GlassChoiceLens'
import { Icon } from './Icon'
import type { IconName } from './icons'
import { useRadioKeys } from './useRadioKeys'
import './segmented.css'

export interface SegmentedOption<T extends string> {
  value: T
  label: string
  icon?: IconName
}

export interface SegmentedProps<T extends string> {
  /** Accessible name for the group, for example "Schedule view". */
  label: string
  options: ReadonlyArray<SegmentedOption<T>>
  value: T
  onChange: (next: T) => void
  /** Stretch to the full width with equal-width options. */
  fullWidth?: boolean
  /** Show only the icons. The labels stay as the names for screen readers. */
  iconOnly?: boolean
  className?: string
}

/** Switch between a few views or modes. Use RadioGroup when options need descriptions. */
export function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
  fullWidth = false,
  iconOnly = false,
  className,
}: SegmentedProps<T>) {
  const { register, onKeyDown } = useRadioKeys(options.length, (index) => {
    const option = options[index]
    if (option) onChange(option.value)
  })

  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cx('fx-segmented', className)}
      data-full={fullWidth ? 'true' : undefined}
      data-icons={iconOnly ? 'true' : undefined}
    >
      <GlassChoiceLens
        index={options.findIndex((o) => o.value === value)}
        item=".fx-segmented__option"
        veil="var(--glass-plate)"
      />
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
            className="fx-segmented__option"
            onClick={() => onChange(option.value)}
            onKeyDown={(event) => onKeyDown(event, index)}
          >
            {option.icon ? <Icon name={option.icon} size={iconOnly ? 'md' : 'sm'} /> : null}
            {iconOnly && option.icon ? (
              <span className="fx-visually-hidden">{option.label}</span>
            ) : (
              option.label
            )}
          </button>
        )
      })}
    </div>
  )
}
