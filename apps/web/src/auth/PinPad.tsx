import { type CSSProperties, type ReactNode, useCallback, useEffect, useRef, useState } from 'react'
import './auth.css'

const LENGTH = 6
/** How long a typed key stays lit: a blink, long enough to see and too short to read. */
const FLASH_MS = 120
const MARKS = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth'] as const
const ROWS = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
]
/** The letters under each digit, as on a phone's keypad. */
const LETTERS: Record<string, string> = {
  '2': 'ABC',
  '3': 'DEF',
  '4': 'GHI',
  '5': 'JKL',
  '6': 'MNO',
  '7': 'PQRS',
  '8': 'TUV',
  '9': 'WXYZ',
}

export interface PinPadProps {
  /** Names the group for screen readers, for example "Enter your PIN". */
  label: string
  /** Called with the six digits as soon as the last one is entered. */
  onComplete: (pin: string) => void
  error?: string
  disabled?: boolean
  /** The PIN is with the server: the marks move and it says so, so the wait is not a freeze. */
  checking?: boolean
  /** What it says while the marks move. */
  checkingText?: string
  /** The top of the red block: the name, as the page's heading or not, and a line under it. */
  heading?: ReactNode
  subtitle?: string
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
  checkingText = 'Checking your PIN',
  heading = (
    <p className="fx-auth__word" aria-hidden="true">
      FlexHub
    </p>
  ),
  subtitle = 'Enter your PIN to start the day.',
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

  // A key typed on a keyboard lights its tile for a blink, as a tap does, so there is something to
  // see; it is gone before anyone looking over a shoulder could follow the digits.
  const [lit, setLit] = useState<string | null>(null)
  const unlight = useRef<ReturnType<typeof setTimeout> | null>(null)
  const flash = useCallback((which: string) => {
    if (unlight.current) clearTimeout(unlight.current)
    setLit(which)
    unlight.current = setTimeout(() => setLit(null), FLASH_MS)
  }, [])
  useEffect(
    () => () => {
      if (unlight.current) clearTimeout(unlight.current)
    },
    [],
  )
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return
      if (state.current.disabled) return
      if (/^[0-9]$/.test(event.key)) {
        flash(event.key)
        press(event.key)
      } else if (event.key === 'Backspace') {
        flash('delete')
        erase()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [press, erase, flash])

  const filled = checking ? LENGTH : digits.length
  const key = (digit: string) => (
    <button
      key={digit}
      type="button"
      className="fx-pin__key"
      data-lit={lit === digit ? 'true' : undefined}
      disabled={disabled}
      onClick={() => press(digit)}
    >
      {digit}
      <span className="fx-pin__letters" aria-hidden="true">
        {LETTERS[digit] ?? ''}
      </span>
    </button>
  )
  return (
    <div role="group" aria-label={label} className="fx-pin">
      {/* The red block: the name, the shift strip that fills as digits go in, and the team. */}
      <section className="fx-auth__hero">
        {heading}
        <p className="fx-auth__subtitle">{subtitle}</p>
        <div
          className="fx-pin__marks"
          aria-hidden="true"
          data-checking={checking ? 'true' : undefined}
          style={{ '--at': `${(filled / LENGTH) * 100}%` } as CSSProperties}
        >
          {MARKS.map((name, i) => (
            <span
              key={name}
              className="fx-pin__mark"
              data-filled={i < filled ? 'true' : undefined}
            />
          ))}
          <span className="fx-pin__tick" />
        </div>
        <div className="fx-pin__labels">
          <span aria-hidden="true">Start</span>
          <p role="status" className="fx-pin__count">
            {checking ? checkingText : `${digits.length} of ${LENGTH} digits`}
          </p>
          <span aria-hidden="true">In</span>
        </div>
        {error ? (
          <p role="alert" className="fx-pin__error">
            {error}
          </p>
        ) : (
          <p className="fx-pin__error" aria-hidden="true">
            {'\u00a0'}
          </p>
        )}
        <span className="fx-auth__team">Fulfillment</span>
      </section>
      <div className="fx-auth__body">
        <div className="fx-pin__keys">
          {ROWS.flat().map(key)}
          <span className="fx-pin__key fx-pin__key--blank" aria-hidden="true" />
          {key('0')}
          <button
            type="button"
            className="fx-pin__key fx-pin__key--delete"
            data-lit={lit === 'delete' ? 'true' : undefined}
            aria-label="Delete last digit"
            disabled={disabled}
            onClick={erase}
          >
            Delete
          </button>
        </div>
        <p className="fx-pin__type" aria-hidden="true">
          Or type it.
        </p>
      </div>
    </div>
  )
}
