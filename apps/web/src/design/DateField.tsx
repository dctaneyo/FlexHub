import {
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { createPortal } from 'react-dom'
import { useLayout } from '../shell/useLayout'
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
import { useSlideOut } from './leave'
import { PickerTrigger } from './PickerTrigger'
import { placePopover } from './placePopover'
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
    // Dropped down, focus goes back to the date it came from; a sheet does this itself.
    if (dropDown) trigger.current?.focus()
  }

  const today = todayIso()
  const trigger = useRef<HTMLButtonElement | null>(null)
  // A phone gets a sheet from the bottom, in reach of a thumb. A wider screen gets a calendar
  // that drops down from the date, as on macOS, and leaves the page as it is.
  const dropDown = useLayout() !== 'phone'
  const close = () => {
    setOpen(false)
    trigger.current?.focus()
  }
  const calendar = (
    <Calendar
      focused={focused}
      onFocus={setFocused}
      selected={value}
      today={today}
      outside={outside}
      onChoose={choose}
    />
  )
  return (
    <>
      <PickerTrigger
        triggerRef={trigger}
        popup="dialog"
        expanded={dropDown ? open : undefined}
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
      {dropDown ? (
        open ? (
          <CalendarPopover label={label} anchor={trigger} onClose={close}>
            {calendar}
            <div className="fx-calendar__foot">
              <Button
                variant="quiet"
                className="fx-text-button"
                disabled={outside(today)}
                onClick={() => choose(today)}
              >
                Today
              </Button>
            </div>
          </CalendarPopover>
        ) : null
      ) : (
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
          {calendar}
        </Sheet>
      )}
    </>
  )
}

/**
 * The calendar dropped down under its field, centred on it and kept on the screen. A click outside
 * or Escape closes it; nothing behind it is dimmed.
 */
function CalendarPopover(props: {
  label: string
  anchor: RefObject<HTMLButtonElement | null>
  onClose: () => void
  children: ReactNode
}) {
  const scrim = useRef<HTMLDivElement | null>(null)
  const pop = useRef<HTMLDivElement | null>(null)
  useSlideOut(scrim, true)
  const [style, setStyle] = useState<CSSProperties>({ top: 0, left: 0, opacity: 0 })
  useLayoutEffect(() => {
    const a = props.anchor.current?.getBoundingClientRect()
    const el = pop.current
    if (!a || !el) return
    const size = { width: el.offsetWidth, height: el.scrollHeight }
    const viewport = { width: window.innerWidth, height: window.innerHeight }
    const placed = placePopover({ anchor: a, size, viewport })
    const centred = a.left + a.width / 2 - size.width / 2
    const left = Math.max(8, Math.min(centred, viewport.width - 8 - size.width))
    setStyle({ top: placed.top, left, maxHeight: placed.maxHeight, opacity: 1 })
  }, [props.anchor])
  useEffect(() => {
    pop.current?.querySelector<HTMLElement>('[data-autofocus]')?.focus()
  }, [])
  return createPortal(
    // biome-ignore lint/a11y/noStaticElementInteractions: tap-away backdrop; keyboard users close it with Escape
    <div
      ref={scrim}
      role="presentation"
      className="fx-popover-scrim"
      data-choices="true"
      onClick={(event) => {
        if (event.target === event.currentTarget) props.onClose()
      }}
    >
      <div
        ref={pop}
        role="dialog"
        aria-label={props.label}
        className="fx-calendar-pop"
        style={style}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.preventDefault()
            props.onClose()
          }
        }}
      >
        {props.children}
      </div>
    </div>,
    document.body,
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
        <Text as="h3" variant="lead" className="fx-calendar__title" aria-live="polite">
          {title}
        </Text>
        <IconButton
          icon="chevron-left"
          label="Previous month"
          className="fx-calendar__step"
          onClick={() => onFocus(addMonths(focused, -1))}
        />
        <IconButton
          icon="chevron-right"
          label="Next month"
          className="fx-calendar__step"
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
                {day}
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
