import { type InputHTMLAttributes, useId } from 'react'
import { describedBy, FieldFrame } from './FieldFrame'

export interface TextFieldProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'value' | 'onChange' | 'size'> {
  label: string
  value: string
  onChange: (value: string) => void
  /** Help shown under the field. Replaced by `error` when there is one. */
  hint?: string
  error?: string
  /** Text types only. Dates and times use the DatePicker and TimePicker. */
  type?: 'text' | 'search' | 'tel' | 'email' | 'password' | 'url'
}

export function TextField({
  label,
  value,
  onChange,
  hint,
  error,
  type = 'text',
  id: idProp,
  className,
  ...rest
}: TextFieldProps) {
  const generated = useId()
  const id = idProp ?? generated
  return (
    <FieldFrame id={id} label={label} hint={hint} error={error}>
      <input
        {...rest}
        id={id}
        type={type}
        value={value}
        className={`fx-field__control${className ? ` ${className}` : ''}`}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, hint, error)}
        onChange={(event) => onChange(event.target.value)}
      />
    </FieldFrame>
  )
}
