import { useRef, useState } from 'react'
import { OptionList } from './OptionList'
import { PickerTrigger } from './PickerTrigger'
import { Sheet } from './Sheet'

export interface PickerOption<T extends string> {
  value: T
  label: string
  description?: string
}

export interface PickerProps<T extends string> {
  label: string
  options: ReadonlyArray<PickerOption<T>>
  value: T | null
  onChange: (next: T) => void
  placeholder?: string
  hint?: string
  error?: string
  disabled?: boolean
}

/**
 * Choose one option from a short list. Replaces the browser's select: tapping opens a sheet
 * with large, readable options instead of a tiny native wheel or dropdown.
 */
export function Picker<T extends string>({
  label,
  options,
  value,
  onChange,
  placeholder = 'Choose one',
  hint,
  error,
  disabled,
}: PickerProps<T>) {
  const [open, setOpen] = useState(false)
  const trigger = useRef<HTMLButtonElement | null>(null)
  const selected = options.find((o) => o.value === value)

  return (
    <>
      <PickerTrigger
        label={label}
        valueText={selected?.label ?? ''}
        placeholder={placeholder}
        hint={hint}
        error={error}
        disabled={disabled}
        triggerRef={trigger}
        onOpen={() => setOpen(true)}
      />
      <Sheet open={open} title={label} onClose={() => setOpen(false)}>
        <OptionList
          label={label}
          options={options}
          value={value}
          onSelect={(next) => {
            onChange(next as T)
            setOpen(false)
          }}
        />
      </Sheet>
    </>
  )
}
