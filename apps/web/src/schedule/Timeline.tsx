import { useRef, useState } from 'react'
import { minuteOfDay } from '../batches/log'
import { cx } from '../design/cx'
import { Icon } from '../design/Icon'
import { formatHourShort, formatTime } from '../design/time'
import { type Member, working } from '../team/roster'
import type { EntryRow } from './model'
import { byArrival, dragTo, hourMarks, percent, type Range } from './span'
import './timeline.css'

export interface TimelineProps {
  members: readonly Member[]
  entries: readonly EntryRow[]
  range: Range
  /** Spike windows to shade behind the rows. */
  spikes: readonly { from: number; to: number; delta: number }[]
  /** Minutes into the day, only when this is today. */
  nowMin: number | null
  onOpen: (entry: EntryRow) => void
  /** A block dragged to a new time with a mouse. */
  onMove: (entry: EntryRow, startMin: number) => void
}
interface Drag {
  id: string
  startMin: number
  moved: boolean
}
const DRAG_PX = 4
const wordFor = (kind: 'break' | 'meal') => (kind === 'break' ? 'Break, 15 min' : 'Meal, 30 min')
/**
 * The day on one page: people down the side, hours across. Each person's shift is a bar, with their
 * break and meal as blocks on it. Open any block to change it; with a mouse, drag it to move it.
 */
export function Timeline({
  members,
  entries,
  range,
  spikes,
  nowMin,
  onOpen,
  onMove,
}: TimelineProps) {
  const track = useRef<HTMLDivElement | null>(null)
  const [drag, setDrag] = useState<Drag | null>(null)
  const origin = useRef<{ x: number; entry: EntryRow } | null>(null)
  const justDragged = useRef(false)
  const span = range.to - range.from
  const marks = hourMarks(range)
  const showNow = nowMin !== null && nowMin >= range.from && nowMin <= range.to

  const startDrag = (event: React.PointerEvent<HTMLButtonElement>, entry: EntryRow) => {
    // A finger scrolls the timeline; only a mouse drags a block. Touch opens the sheet instead.
    // One already taken has happened, so it stays where it was.
    if (event.pointerType !== 'mouse' || event.button !== 0 || entry.takenAt !== null) return
    origin.current = { x: event.clientX, entry }
    event.currentTarget.setPointerCapture(event.pointerId)
  }
  const moveDrag = (event: React.PointerEvent<HTMLButtonElement>) => {
    const o = origin.current
    const width = track.current?.getBoundingClientRect().width
    if (!o || !width) return
    const dx = event.clientX - o.x
    if (!drag?.moved && Math.abs(dx) < DRAG_PX) return
    const startMin = dragTo(o.entry.startMin, (dx / width) * span, o.entry.lengthMin, range)
    setDrag({ id: o.entry.id, startMin, moved: true })
  }
  const endDrag = () => {
    const o = origin.current
    origin.current = null
    if (o && drag?.moved) {
      justDragged.current = true
      if (drag.startMin !== o.entry.startMin) onMove(o.entry, drag.startMin)
    }
    setDrag(null)
  }

  return (
    <div className="fx-timeline" data-dragging={drag ? 'true' : undefined}>
      <div className="fx-timeline__scroll">
        <div className="fx-timeline__grid" style={{ '--hours': span / 60 } as React.CSSProperties}>
          <div className="fx-timeline__row fx-timeline__row--axis" aria-hidden="true">
            <span className="fx-timeline__who" />
            <div className="fx-timeline__track">
              {marks.slice(0, -1).map((m) => (
                <span
                  key={m}
                  className="fx-timeline__hour"
                  style={{ '--at': `${percent(m, range)}%` } as React.CSSProperties}
                >
                  {formatHourShort(m)}
                </span>
              ))}
            </div>
          </div>
          <ul className="fx-timeline__rows" aria-label="Breaks and meals by person">
            {byArrival(members).map((m) => {
              const hours = working(m)
              const mine = entries.filter((e) => e.shiftId === m.id)
              return (
                <li key={m.id} className="fx-timeline__row">
                  <span className="fx-timeline__who">{m.name}</span>
                  <div className="fx-timeline__track" ref={m === members[0] ? track : undefined}>
                    <span
                      className="fx-timeline__shift"
                      data-away={m.callOut ? 'true' : undefined}
                      style={
                        {
                          '--from': `${percent(hours.startMin, range)}%`,
                          '--to': `${percent(hours.endMin, range)}%`,
                        } as React.CSSProperties
                      }
                    />
                    {mine.map((e) => {
                      const dragging = drag?.id === e.id
                      const start = dragging ? drag.startMin : e.startMin
                      const taken = e.takenAt !== null
                      const skipped = e.kind === 'break' && e.skippedAt != null
                      return (
                        <button
                          key={e.id}
                          type="button"
                          className={cx('fx-timeline__block')}
                          data-kind={e.kind}
                          data-state={taken ? 'taken' : skipped ? 'skipped' : 'open'}
                          data-dragging={dragging ? 'true' : undefined}
                          style={
                            {
                              '--at': `${percent(start, range)}%`,
                              '--len': `${(e.lengthMin / span) * 100}%`,
                            } as React.CSSProperties
                          }
                          onPointerDown={(ev) => startDrag(ev, e)}
                          onPointerMove={moveDrag}
                          onPointerUp={endDrag}
                          onPointerCancel={endDrag}
                          onClick={() => {
                            if (justDragged.current) {
                              justDragged.current = false
                              return
                            }
                            onOpen(e)
                          }}
                        >
                          <span className="fx-visually-hidden">
                            {m.name}, {wordFor(e.kind)}, {formatTime(start)}
                            {taken ? `. Taken ${formatTime(minuteOfDay(e.takenAt ?? 0))}` : ''}
                            {skipped ? '. Skipped' : ''}
                            {e.locked ? '. Kept' : ''}
                          </span>
                          {e.kind === 'meal' ? (
                            <span className="fx-timeline__word" aria-hidden="true">
                              Meal
                            </span>
                          ) : null}
                          {taken ? <Icon name="check" size="sm" /> : null}
                          {skipped ? <Icon name="close" size="sm" /> : null}
                          {dragging ? (
                            <span className="fx-timeline__tip" aria-hidden="true">
                              {formatTime(start)}
                            </span>
                          ) : null}
                        </button>
                      )
                    })}
                  </div>
                </li>
              )
            })}
          </ul>
          {/* Spike windows sit behind the rows; the minute it is now sits over them. */}
          <div className="fx-timeline__overlay" aria-hidden="true">
            <div className="fx-timeline__track">
              {spikes.map((s) => (
                <span
                  key={s.from}
                  className="fx-timeline__spike"
                  style={
                    {
                      '--from': `${percent(Math.max(s.from, range.from), range)}%`,
                      '--to': `${percent(Math.min(s.to, range.to), range)}%`,
                    } as React.CSSProperties
                  }
                />
              ))}
            </div>
          </div>
          <div className="fx-timeline__overlay" data-top="true" aria-hidden="true">
            <div className="fx-timeline__track">
              {showNow ? (
                <span
                  className="fx-timeline__now"
                  style={{ '--at': `${percent(nowMin, range)}%` } as React.CSSProperties}
                >
                  <span className="fx-timeline__nowtag">{formatTime(nowMin)}</span>
                </span>
              ) : null}
            </div>
          </div>
        </div>
      </div>
      <p className="fx-timeline__legend" aria-hidden="true">
        <span data-key="shift">Shift</span>
        <span data-key="break">Break</span>
        <span data-key="meal">Meal</span>
        <span data-key="spike">Spike</span>
        <span data-key="taken">Taken</span>
      </p>
    </div>
  )
}
