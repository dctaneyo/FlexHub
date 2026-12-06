import type { KeyboardEvent } from 'react'
import { Icon } from './Icon'
import type { IconName } from './icons'
import type { ThemePreference } from './theme'
import './theme-switch.css'

const options: Array<{ value: ThemePreference; label: string; icon: IconName }> = [
  { value: 'auto', label: 'Auto', icon: 'contrast' },
  { value: 'light', label: 'Light', icon: 'sun' },
  { value: 'dark', label: 'Dark', icon: 'moon' },
]

export interface ThemeSwitchProps {
  value: ThemePreference
  onChange: (next: ThemePreference) => void
}

/** Three-way appearance choice. Task 3's Segmented control will generalize this. */
export function ThemeSwitch({ value, onChange }: ThemeSwitchProps) {
  const move = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const step =
      event.key === 'ArrowRight' || event.key === 'ArrowDown'
        ? 1
        : event.key === 'ArrowLeft' || event.key === 'ArrowUp'
          ? -1
          : 0
    if (!step) return
    event.preventDefault()
    const next = options[(index + step + options.length) % options.length]
    if (next) onChange(next.value)
  }

  return (
    <div role="radiogroup" aria-label="Appearance" className="fx-theme-switch">
      {options.map((option, index) => {
        const selected = option.value === value
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={selected}
            tabIndex={selected ? 0 : -1}
            className="fx-theme-switch__option"
            onClick={() => onChange(option.value)}
            onKeyDown={(event) => move(event, index)}
          >
            <Icon name={option.icon} size="sm" />
            {option.label}
          </button>
        )
      })}
    </div>
  )
}
