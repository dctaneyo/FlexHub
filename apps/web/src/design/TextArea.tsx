import { type Ref, type TextareaHTMLAttributes, useId } from 'react'
import { describedBy, FieldFrame } from './FieldFrame'

export interface TextAreaProps
  extends Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'value' | 'onChange'> {
  label: string
  value: string
  onChange: (value: string) => void
  hint?: string
  error?: string
  /** The textarea itself, for moving focus to it. */
  ref?: Ref<HTMLTextAreaElement>
}

export function TextArea({
  label,
  value,
  onChange,
  hint,
  error,
  rows = 3,
  id: idProp,
  className,
  ...rest
}: TextAreaProps) {
  const generated = useId()
  const id = idProp ?? generated
  return (
    <FieldFrame id={id} label={label} hint={hint} error={error}>
      <textarea
        {...rest}
        id={id}
        rows={rows}
        value={value}
        className={`fx-field__control${className ? ` ${className}` : ''}`}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, hint, error)}
        onChange={(event) => onChange(event.target.value)}
      />
    </FieldFrame>
  )
}
