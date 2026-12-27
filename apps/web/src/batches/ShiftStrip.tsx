import type { CSSProperties } from 'react'
import type { StripMark } from './tileView'

/** The stretch of the day every strip on the screen shares, so their marks line up tile to tile. */
export interface StripSpan {
  lo: number
  hi: number
}
/** The earliest start to the latest end of everyone shown, in minutes into the day. */
export function spanOf(shifts: Iterable<{ startMin: number; endMin: number }>): StripSpan | null {
  let lo = Number.POSITIVE_INFINITY
  let hi = Number.NEGATIVE_INFINITY
  for (const s of shifts) {
    lo = Math.min(lo, s.startMin)
    hi = Math.max(hi, s.endMin)
  }
  return hi > lo ? { lo, hi } : null
}
const clamp = (n: number) => Math.min(100, Math.max(0, n))
/**
 * The shift as a thin bar, with the break and meal on it and a tick for now. It only shows; the
 * words on the tile or under the strip say the same thing.
 */
export function ShiftStrip(props: {
  startMin: number
  endMin: number
  marks: readonly StripMark[]
  nowMin: number | null
  /** The shared stretch of the day; without it the strip is this shift alone. */
  span?: StripSpan | null
  /** The taller strip in a person's panel. */
  big?: boolean
}) {
  const lo = props.span?.lo ?? props.startMin
  const hi = props.span?.hi ?? props.endMin
  const width = Math.max(1, hi - lo)
  const at = (min: number) => `${clamp(((min - lo) / width) * 100).toFixed(2)}%`
  const len = (from: number, minutes: number) =>
    `${(clamp(((from + minutes - lo) / width) * 100) - clamp(((from - lo) / width) * 100)).toFixed(2)}%`
  const now = props.nowMin
  return (
    <span className="fx-strip" data-size={props.big ? 'day' : undefined} aria-hidden="true">
      <span
        className="fx-strip__shift"
        style={
          {
            '--at': at(props.startMin),
            '--len': len(props.startMin, props.endMin - props.startMin),
          } as CSSProperties
        }
      />
      {props.marks.map((m) => (
        <span
          key={`${m.kind}-${m.startMin}`}
          className="fx-strip__mark"
          data-kind={m.kind}
          data-state={m.state}
          style={{ '--at': at(m.startMin), '--len': len(m.startMin, m.lengthMin) } as CSSProperties}
        />
      ))}
      {now !== null && now >= lo && now <= hi ? (
        <span className="fx-strip__now" style={{ '--at': at(now) } as CSSProperties} />
      ) : null}
    </span>
  )
}
