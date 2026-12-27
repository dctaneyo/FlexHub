import { useCallback, useEffect, useRef, useState } from 'react'
import { Icon } from '../design/Icon'
import './auth.css'

const LENGTH = 6
const MARKS = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth'] as const
const ROWS = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
]

export interface PinPadProps {
  /** Names the group for screen readers, for example "Enter your PIN". */
  label: string
  /** Called with the six digits as soon as the last one is entered. */
  onComplete: (pin: string) => void
  error?: string
  disabled?: boolean
  /** The PIN is with the server: the marks move and it says so, so the wait is not a freeze. */
  checking?: boolean
}

/**
 * A large numeric keypad for entering a PIN with a thumb, with a physical keyboard as a bonus.
 * Digits are never shown, only how many have been entered. It submits itself on the sixth digit
 * and clears, ready for another try.
 */
export function PinPad({
  label,
  onComplete,
  error,
  disabled = false,
  checking = false,
}: PinPadProps) {
  const [digits, setDigits] = useState('')
  // Keep the latest values for the keyboard listener without re-attaching it on every digit.
  const state = useRef({ digits, disabled, onComplete })
  state.current = { digits, disabled, onComplete }

  const press = useCallback((digit: string) => {
    const { digits: current, disabled: off, onComplete: done } = state.current
    if (off || current.length >= LENGTH) return
    const next = current + digit
    if (next.length === LENGTH) {
      setDigits('')
      state.current = { ...state.current, digits: '' }
      done(next)
    } else {
      setDigits(next)
    }
  }, [])

  const erase = useCallback(() => {
    if (state.current.disabled) return
    setDigits((current) => current.slice(0, -1))
  }, [])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return
      if (/^[0-9]$/.test(event.key)) press(event.key)
      else if (event.key === 'Backspace') erase()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [press, erase])

  return (
    <div role="group" aria-label={label} className="fx-pin">
      <div
        className="fx-pin__marks"
        aria-hidden="true"
        data-checking={checking ? 'true' : undefined}
      >
        {MARKS.map((name, i) => (
          <span
            key={name}
            className="fx-pin__mark"
            data-filled={checking || i < digits.length ? 'true' : undefined}
          />
        ))}
      </div>
      <p role="status" className="fx-pin__count">
        {checking ? 'Checking your PIN' : `${digits.length} of ${LENGTH} digits`}
      </p>
      {error ? (
        <p role="alert" className="fx-pin__error">
          {error}
        </p>
      ) : (
        <p className="fx-pin__error" aria-hidden="true">
          {'\u00a0'}
        </p>
      )}

      <div className="fx-pin__keys">
        {ROWS.flat().map((digit) => (
          <button
            key={digit}
            type="button"
            className="fx-pin__key"
            disabled={disabled}
            onClick={() => press(digit)}
          >
            {digit}
          </button>
        ))}
        <span className="fx-pin__key fx-pin__key--blank" aria-hidden="true" />
        <button
          type="button"
          className="fx-pin__key"
          disabled={disabled}
          onClick={() => press('0')}
        >
          0
        </button>
        <button
          type="button"
          className="fx-pin__key"
          aria-label="Delete last digit"
          disabled={disabled}
          onClick={erase}
        >
          <Icon name="backspace" />
        </button>
      </div>
    </div>
  )
}
