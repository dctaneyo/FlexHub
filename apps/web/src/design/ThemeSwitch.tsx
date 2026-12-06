import { Segmented } from './Segmented'
import type { ThemePreference } from './theme'

const options = [
  { value: 'auto', label: 'Auto', icon: 'contrast' },
  { value: 'light', label: 'Light', icon: 'sun' },
  { value: 'dark', label: 'Dark', icon: 'moon' },
] as const

export interface ThemeSwitchProps {
  value: ThemePreference
  onChange: (next: ThemePreference) => void
  /** Fill the available width in three equal parts. */
  fullWidth?: boolean
}

/** The three-way appearance choice: follow the device, or force light or dark. */
export function ThemeSwitch({ value, onChange, fullWidth }: ThemeSwitchProps) {
  return (
    <Segmented
      label="Appearance"
      options={options}
      value={value}
      onChange={onChange}
      fullWidth={fullWidth}
    />
  )
}
