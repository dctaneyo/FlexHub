import type { CSSProperties } from 'react'
import { cx } from './cx'
import { formatHourShort, QUARTER } from './time'
import './ruler.css'

export interface RulerBand {
  start: number
  end: number
  /** Said by screen readers, for example "Spike, 15 more team members". */
  label: string
}

export interface RulerProps {
  /** Minutes from midnight. Should be on a quarter-hour. */
  start: number
  end: number
  /** Pixels between quarter-hour ticks. */
  quarterPx?: number
  orientation?: 'horizontal' | 'vertical'
  /** Time ranges to shade, such as spike windows. */
  bands?: readonly RulerBand[]
  /** A time to mark, such as now. */
  marker?: number
  markerLabel?: string
  className?: string
}

/**
 * FlexHub's signature element: a ruler with a tick every quarter-hour, longer at the half
 * hour and the hour. Because breaks and meals only land on quarter-hours, the ticks are the
 * app's real grid. Use it wherever time is laid out, not as decoration.
 */
export function Ruler({
  start,
  end,
  quarterPx = 24,
  orientation = 'horizontal',
  bands = [],
  marker,
  markerLabel = 'Now',
  className,
}: RulerProps) {
  const quarters = Math.round((end - start) / QUARTER)
  const at = (minutes: number) => (minutes - start) / QUARTER

  const ticks: Array<{ minutes: number; kind: 'hour' | 'half' | 'quarter' }> = []
  for (let i = 0; i <= quarters; i++) {
    const minutes = start + i * QUARTER
    ticks.push({
      minutes,
      kind: minutes % 60 === 0 ? 'hour' : minutes % 30 === 0 ? 'half' : 'quarter',
    })
  }

  return (
    <div
      className={cx('fx-ruler', className)}
      data-orientation={orientation}
      style={{ '--quarter': `${quarterPx}px`, '--count': quarters } as CSSProperties}
    >
      {bands.map((band) => (
        <div
          key={`${band.start}-${band.end}`}
          role="img"
          aria-label={band.label}
          data-band=""
          className="fx-ruler__band"
          style={
            {
              '--from': at(band.start),
              '--span': (band.end - band.start) / QUARTER,
            } as CSSProperties
          }
        />
      ))}
      <div className="fx-ruler__ticks" aria-hidden="true">
        {ticks.map(({ minutes, kind }) => (
          <span
            key={minutes}
            className="fx-ruler__tick"
            data-tick={kind}
            data-minutes={minutes}
            style={{ '--from': at(minutes) } as CSSProperties}
          >
            {kind === 'hour' ? (
              <span className="fx-ruler__label">{formatHourShort(minutes)}</span>
            ) : null}
          </span>
        ))}
      </div>
      {marker !== undefined ? (
        <div
          role="img"
          aria-label={markerLabel}
          data-marker=""
          className="fx-ruler__marker"
          style={{ '--from': at(marker) } as CSSProperties}
        />
      ) : null}
    </div>
  )
}
