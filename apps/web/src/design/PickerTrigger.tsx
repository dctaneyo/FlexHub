import { type Ref, useId } from 'react'
import { describedBy, FieldFrame, labelId } from './FieldFrame'
import { Icon } from './Icon'
import './picker.css'

export interface PickerTriggerProps {
  label: string
  /** The current value as text, or empty when nothing is chosen. */
  valueText: string
  placeholder: string
  hint?: string
  error?: string
  disabled?: boolean
  onOpen: () => void
  /** What it opens: a sheet (a dialog) or a drop-down menu. */
  popup?: 'dialog' | 'menu'
  expanded?: boolean
  triggerRef?: Ref<HTMLButtonElement>
}

/**
 * The button that opens a picker sheet. It looks like a text field, is named by its label
 * and current value together, and tells assistive tech that it opens a dialog.
 */
export function PickerTrigger({
  label,
  valueText,
  placeholder,
  hint,
  error,
  disabled = false,
  onOpen,
  popup = 'dialog',
  expanded,
  triggerRef,
}: PickerTriggerProps) {
  const id = useId()
  const valueId = `${id}-value`
  return (
    <FieldFrame id={id} label={label} hint={hint} error={error} labelFor={false}>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        className="fx-picker__trigger"
        aria-haspopup={popup}
        aria-expanded={expanded}
        aria-labelledby={`${labelId(id)} ${valueId}`}
        aria-describedby={describedBy(id, hint, error)}
        aria-invalid={error ? true : undefined}
        disabled={disabled}
        data-empty={valueText ? undefined : 'true'}
        onClick={onOpen}
      >
        <span id={valueId} className="fx-picker__value">
          {valueText || placeholder}
        </span>
        <Icon name="chevron-down" size="sm" />
      </button>
    </FieldFrame>
  )
}
