import { type KeyboardEvent, useEffect, useMemo, useRef, useState } from 'react'
import { Button } from './Button'
import {
  addDays,
  addMonths,
  compareIso,
  formatAria,
  formatLong,
  formatMonth,
  monthGrid,
  parseIso,
  todayIso,
  WEEKDAY_LABELS,
} from './date'
import { IconButton } from './IconButton'
import { PickerTrigger } from './PickerTrigger'
import { Sheet } from './Sheet'
import { Text } from './Text'
import './calendar.css'

export interface DateFieldProps {
  label: string
  /** `YYYY-MM-DD`, or an empty string when no date is chosen. */
  value: string
  onChange: (next: string) => void
  min?: string
  max?: string
  hint?: string
  error?: string
  disabled?: boolean
}

/** Pick a calendar date from a month grid. Replaces the browser's date input. */
export function DateField({
  label,
  value,
  onChange,
  min,
  max,
  hint,
  error,
  disabled,
}: DateFieldProps) {
  const [open, setOpen] = useState(false)
  const [focused, setFocused] = useState(value || todayIso())

  const outside = (iso: string) =>
    (min !== undefined && compareIso(iso, min) < 0) ||
    (max !== undefined && compareIso(iso, max) > 0)

  const choose = (iso: string) => {
    onChange(iso)
    setOpen(false)
  }

  const today = todayIso()

  return (
    <>
      <PickerTrigger
        label={label}
        valueText={value ? formatLong(value) : ''}
        placeholder="Choose a date"
        hint={hint}
        error={error}
        disabled={disabled}
        onOpen={() => {
          setFocused(value || todayIso())
          setOpen(true)
        }}
      />
      <Sheet
        open={open}
        title={label}
        onClose={() => setOpen(false)}
        footer={
          <Button disabled={outside(today)} onClick={() => choose(today)}>
            Today
          </Button>
        }
      >
        <Calendar
          focused={focused}
          onFocus={setFocused}
          selected={value}
          today={today}
          outside={outside}
          onChoose={choose}
        />
      </Sheet>
    </>
  )
}

interface CalendarProps {
  focused: string
  onFocus: (iso: string) => void
  selected: string
  today: string
  outside: (iso: string) => boolean
  onChoose: (iso: string) => void
}

function Calendar({ focused, onFocus, selected, today, outside, onChoose }: CalendarProps) {
  const ymd = parseIso(focused) ?? { y: 1970, m: 1, d: 1 }
  const title = formatMonth(ymd.y, ymd.m)
  const weeks = useMemo(
    () => monthGrid(ymd.y, ymd.m).filter((week) => week.some((cell) => cell.inMonth)),
    [ymd.y, ymd.m],
  )
  const grid = useRef<HTMLTableElement | null>(null)
  const moveFocus = useRef(false)

  // After an arrow key crosses into another month, the new day button must take focus.
  useEffect(() => {
    if (!moveFocus.current) return
    moveFocus.current = false
    grid.current?.querySelector<HTMLElement>(`[data-iso="${focused}"]`)?.focus()
  }, [focused])

  const onKeyDown = (event: KeyboardEvent<HTMLTableElement>) => {
    const steps: Record<string, string> = {
      ArrowLeft: addDays(focused, -1),
      ArrowRight: addDays(focused, 1),
      ArrowUp: addDays(focused, -7),
      ArrowDown: addDays(focused, 7),
      PageUp: addMonths(focused, -1),
      PageDown: addMonths(focused, 1),
    }
    const next = steps[event.key]
    if (!next) return
    event.preventDefault()
    moveFocus.current = true
    onFocus(next)
  }

  return (
    <div className="fx-calendar">
      <div className="fx-calendar__header">
        <IconButton
          icon="chevron-left"
          label="Previous month"
          onClick={() => onFocus(addMonths(focused, -1))}
        />
        <Text as="h3" variant="title3" aria-live="polite">
          {title}
        </Text>
        <IconButton
          icon="chevron-right"
          label="Next month"
          onClick={() => onFocus(addMonths(focused, 1))}
        />
      </div>

      <table
        ref={grid}
        // biome-ignore lint/a11y/noNoninteractiveElementToInteractiveRole: the ARIA date-picker pattern is a table with role="grid"
        role="grid"
        aria-label={title}
        className="fx-calendar__grid"
        onKeyDown={onKeyDown}
      >
        <thead>
          <tr>
            {WEEKDAY_LABELS.map((day) => (
              <th key={day} scope="col" className="fx-calendar__weekday">
                {day.slice(0, 2)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeks.map((week) => (
            <tr key={week[0]?.iso}>
              {week.map((cell) => {
                if (!cell.inMonth) return <td key={cell.iso} className="fx-calendar__blank" />
                const isSelected = cell.iso === selected
                const isFocus = cell.iso === focused
                return (
                  <td key={cell.iso} className="fx-calendar__cell">
                    <button
                      type="button"
                      data-iso={cell.iso}
                      data-autofocus={isFocus ? '' : undefined}
                      data-today={cell.iso === today ? 'true' : undefined}
                      aria-label={formatAria(cell.iso)}
                      aria-pressed={isSelected}
                      aria-current={cell.iso === today ? 'date' : undefined}
                      tabIndex={isFocus ? 0 : -1}
                      disabled={outside(cell.iso)}
                      className="fx-calendar__day"
                      onClick={() => onChoose(cell.iso)}
                    >
                      {parseIso(cell.iso)?.d}
                    </button>
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
