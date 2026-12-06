import type { ReactNode } from 'react'
import { Icon } from './Icon'
import './field.css'

export interface FieldFrameProps {
  id: string
  label: string
  hint?: string
  error?: string
  children: ReactNode
}

export const hintId = (id: string) => `${id}-hint`
export const errorId = (id: string) => `${id}-error`

/** The label, hint and error message shared by every text-entry control. */
export function FieldFrame({ id, label, hint, error, children }: FieldFrameProps) {
  return (
    <div className="fx-field" data-invalid={error ? 'true' : undefined}>
      <label htmlFor={id} className="fx-field__label">
        {label}
      </label>
      {children}
      {error ? (
        <p id={errorId(id)} role="alert" className="fx-field__message" data-kind="error">
          <Icon name="close" size="sm" />
          {error}
        </p>
      ) : hint ? (
        <p id={hintId(id)} className="fx-field__message" data-kind="hint">
          {hint}
        </p>
      ) : null}
    </div>
  )
}

/** Builds the aria-describedby value for whichever message is showing. */
export function describedBy(id: string, hint?: string, error?: string): string | undefined {
  if (error) return errorId(id)
  if (hint) return hintId(id)
  return undefined
}
