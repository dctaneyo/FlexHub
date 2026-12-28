import { useRef, useState } from 'react'
import { useLayout } from '../shell/useLayout'
import { MenuPopover } from './Menu'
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
 * Choose one option from a short list. Replaces the browser's select. On a phone, tapping opens
 * a sheet with large, readable options; on a wider screen a short list drops down from the field
 * instead, as a menu does on macOS and iPadOS.
 */
/** Up to this many choices drop down on a wider screen; a longer list keeps its sheet. */
const DROP_DOWN_MAX = 6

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
  const dropDown = useLayout() !== 'phone' && options.length <= DROP_DOWN_MAX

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
        popup={dropDown ? 'menu' : 'dialog'}
        expanded={dropDown ? open : undefined}
        onOpen={() => setOpen(true)}
      />
      {dropDown ? (
        open ? (
          <MenuPopover
            label={label}
            anchor={trigger}
            choices
            items={options.map((o) => ({
              label: o.label,
              checked: o.value === value,
              onSelect: () => onChange(o.value),
            }))}
            onClose={() => {
              setOpen(false)
              trigger.current?.focus()
            }}
          />
        ) : null
      ) : (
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
      )}
    </>
  )
}
