import {
  type CSSProperties,
  type KeyboardEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { Button } from './Button'
import { PickerTrigger } from './PickerTrigger'
import { Ruler } from './Ruler'
import { Sheet } from './Sheet'
import { Tag } from './Tag'
import { Text } from './Text'
import {
  clampTime,
  formatTime,
  formatTimeLong,
  QUARTER,
  scrollForTime,
  timeFromScroll,
} from './time'
import './scrubber.css'

const QUARTER_PX = 28

export interface TimeFieldProps {
  label: string
  /** Minutes from midnight (can pass 1440 for the next day), or null when empty. */
  value: number | null
  onChange: (minutes: number) => void
  /** The earliest and latest time that can be chosen. Defaults to one calendar day. */
  min?: number
  max?: number
  /** Where the scrubber starts when there is no value yet. Defaults to `min`. */
  defaultValue?: number
  hint?: string
  error?: string
  disabled?: boolean
}

/**
 * Choose a time by scrubbing a ruler. Times snap to the quarter-hour because that is the grain
 * the whole schedule works in. Replaces the browser's time input.
 */
export function TimeField({
  label,
  value,
  onChange,
  min = 0,
  max = 1440,
  defaultValue,
  hint,
  error,
  disabled,
}: TimeFieldProps) {
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState(value ?? defaultValue ?? min)

  const confirm = () => {
    onChange(draft)
    setOpen(false)
  }

  return (
    <>
      <PickerTrigger
        label={label}
        valueText={value === null ? '' : formatTime(value)}
        placeholder="Choose a time"
        hint={hint}
        error={error}
        disabled={disabled}
        onOpen={() => {
          setDraft(clampTime(value ?? defaultValue ?? min, min, max))
          setOpen(true)
        }}
      />
      <Sheet
        open={open}
        title={label}
        onClose={() => setOpen(false)}
        footer={
          <>
            <Button onClick={() => setOpen(false)}>Cancel</Button>
            <Button variant="primary" onClick={confirm}>
              Set time
            </Button>
          </>
        }
      >
        <div className="fx-time">
          <div className="fx-time__readout">
            <Text as="span" variant="numeral" data aria-hidden="true">
              {formatTime(draft)}
            </Text>
            {draft >= 1440 ? <Tag tone="accent">Next day</Tag> : null}
          </div>

          <Scrubber label={label} value={draft} min={min} max={max} onChange={setDraft} />

          <div className="fx-time__nudges">
            <Button
              disabled={draft <= min}
              onClick={() => setDraft(clampTime(draft - 60, min, max))}
            >
              Back 1 hour
            </Button>
            <Button
              disabled={draft >= max}
              onClick={() => setDraft(clampTime(draft + 60, min, max))}
            >
              Forward 1 hour
            </Button>
            <Button
              disabled={draft <= min}
              onClick={() => setDraft(clampTime(draft - QUARTER, min, max))}
            >
              Back 15 minutes
            </Button>
            <Button
              disabled={draft >= max}
              onClick={() => setDraft(clampTime(draft + QUARTER, min, max))}
            >
              Forward 15 minutes
            </Button>
          </div>
        </div>
      </Sheet>
    </>
  )
}

interface ScrubberProps {
  label: string
  value: number
  min: number
  max: number
  onChange: (minutes: number) => void
}

/** A horizontally scrolling Ruler. The tick under the center line is the chosen time. */
function Scrubber({ label, value, min, max, onChange }: ScrubberProps) {
  const scroller = useRef<HTMLDivElement | null>(null)
  const count = Math.round((max - min) / QUARTER)
  const snaps = useMemo(() => Array.from({ length: count + 1 }, (_, i) => i), [count])

  // Keep the ruler lined up with the value when it changes from a button or key. Skip when the
  // value came from scrolling, so a swipe is never fought by its own update.
  useLayoutEffect(() => {
    const el = scroller.current
    if (!el) return
    const current = clampTime(timeFromScroll(el.scrollLeft, QUARTER_PX, min), min, max)
    if (current === value) return
    el.scrollLeft = scrollForTime(value, QUARTER_PX, min)
  }, [value, min, max])

  const onScroll = () => {
    const el = scroller.current
    if (!el) return
    const next = clampTime(timeFromScroll(el.scrollLeft, QUARTER_PX, min), min, max)
    if (next !== value) onChange(next)
  }

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const moves: Record<string, number> = {
      ArrowRight: clampTime(value + QUARTER, min, max),
      ArrowUp: clampTime(value + QUARTER, min, max),
      ArrowLeft: clampTime(value - QUARTER, min, max),
      ArrowDown: clampTime(value - QUARTER, min, max),
      PageUp: clampTime(value + 60, min, max),
      PageDown: clampTime(value - 60, min, max),
      Home: min,
      End: max,
    }
    const next = moves[event.key]
    if (next === undefined) return
    event.preventDefault()
    onChange(next)
  }

  return (
    <div className="fx-scrubber" style={{ '--quarter': `${QUARTER_PX}px` } as CSSProperties}>
      <div
        ref={scroller}
        role="slider"
        tabIndex={0}
        data-autofocus=""
        aria-label={label}
        aria-orientation="horizontal"
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value}
        aria-valuetext={formatTimeLong(value)}
        className="fx-scrubber__scroller"
        onScroll={onScroll}
        onKeyDown={onKeyDown}
      >
        <div className="fx-scrubber__track">
          <div className="fx-scrubber__ruler">
            <Ruler start={min} end={max} quarterPx={QUARTER_PX} />
            <div className="fx-scrubber__snaps" aria-hidden="true">
              {snaps.map((i) => (
                <span key={i} className="fx-scrubber__snap" style={{ '--i': i } as CSSProperties} />
              ))}
            </div>
          </div>
        </div>
      </div>
      <div className="fx-scrubber__center" aria-hidden="true" />
    </div>
  )
}
