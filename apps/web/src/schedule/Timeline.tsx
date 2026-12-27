import {
  type CSSProperties,
  type PointerEvent,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import { minuteOfDay } from '../batches/log'
import { Icon } from '../design/Icon'
import { formatHourShort, formatTime } from '../design/time'
import { type Member, working } from '../team/roster'
import type { EntryRow } from './model'
import { byArrival, type Carried, dragTo, hourMarks, percent, type Range } from './span'
import './timeline.css'

export interface TimelineProps {
  members: readonly Member[]
  entries: readonly EntryRow[]
  /** People from the day before who are still working after midnight. */
  carried: readonly Carried[]
  range: Range
  /** Spike windows to shade behind the rows. */
  spikes: readonly { from: number; to: number; delta: number }[]
  /** Minutes into the day, only when this is today. */
  nowMin: number | null
  onOpen: (entry: EntryRow) => void
  /** A block dragged to a new time with a mouse. */
  onMove: (entry: EntryRow, startMin: number) => void
  /** The breaks and meals someone is out on right now, shown in amber. */
  out?: ReadonlySet<string>
}
interface Drag {
  id: string
  startMin: number
  moved: boolean
}
const DAY = 1440
/** A pause this long between wheel events starts a new swipe. */
const GESTURE_GAP_MS = 150
/** How many hours fit across the timeline before it scrolls sideways. */
const VISIBLE_HOURS = 8
const DRAG_PX = 4
const wordFor = (kind: 'break' | 'meal') => (kind === 'break' ? 'Break, 15 min' : 'Meal, 30 min')
const at = (value: number) => ({ '--at': `${value}%` }) as CSSProperties
/**
 * The day on one page: people down the side, hours across. Each person's shift is a bar, with their
 * break and meal as blocks on it. Open any block to change it; with a mouse, drag it to move it.
 * The day stops at midnight: a shift that goes on is cut there and says when it ends.
 */
export function Timeline({
  members,
  entries,
  carried,
  range,
  spikes,
  nowMin,
  onOpen,
  onMove,
  out,
}: TimelineProps) {
  const track = useRef<HTMLDivElement | null>(null)
  const [drag, setDrag] = useState<Drag | null>(null)
  const origin = useRef<{ x: number; entry: EntryRow } | null>(null)
  const justDragged = useRef(false)
  const span = range.to - range.from
  const marks = hourMarks(range)
  const showNow = nowMin !== null && nowMin >= range.from && nowMin <= range.to
  const pan = useRef<HTMLDivElement | null>(null)
  const axisPan = useRef<HTMLDivElement | null>(null)
  const scroller = useRef<HTMLDivElement | null>(null)
  // A trackpad swipe is never quite straight. Each one goes up and down or sideways, whichever it
  // started as, until it stops; a plain mouse wheel is left to the browser.
  useEffect(() => {
    const outer = scroller.current
    const inner = pan.current
    if (!outer || !inner) return
    let axis: 'x' | 'y' | null = null
    let last = Number.NEGATIVE_INFINITY
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey) return
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? outer.clientHeight : 1
      let dx = e.deltaX * unit
      let dy = e.deltaY * unit
      if (e.shiftKey && dx === 0) {
        dx = dy
        dy = 0
      }
      if (axis === null || e.timeStamp - last > GESTURE_GAP_MS)
        axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y'
      last = e.timeStamp
      if (axis === 'y' && dx === 0) return
      if (axis === 'x' && dy === 0 && !e.shiftKey) return
      e.preventDefault()
      if (axis === 'x') inner.scrollLeft += dx
      else outer.scrollTop += dy
    }
    outer.addEventListener('wheel', onWheel, { passive: false })
    return () => outer.removeEventListener('wheel', onWheel)
  }, [])
  // About eight hours fit across at once, and a short day fills the width.
  const grid = {
    '--hours': span / 60,
    '--fit': Math.min(span / 60, VISIBLE_HOURS),
  } as CSSProperties
  /** The hours follow the timeline sideways. */
  const follow = () => {
    if (pan.current && axisPan.current) axisPan.current.scrollLeft = pan.current.scrollLeft
  }
  // It opens with now an hour in from the left, or at the first start on another day.
  // biome-ignore lint/correctness/useExhaustiveDependencies: only when the day or its hours change
  useLayoutEffect(() => {
    const el = pan.current
    if (!el) return
    const from = nowMin !== null ? Math.max(range.from, nowMin - 60) : range.from
    el.scrollLeft = ((from - range.from) / span) * el.scrollWidth
    follow()
  }, [range.from, range.to])

  const startDrag = (event: PointerEvent<HTMLButtonElement>, entry: EntryRow) => {
    // A finger scrolls the timeline; only a mouse drags a block. Touch opens the sheet instead.
    // One already taken has happened, so it stays where it was.
    if (event.pointerType !== 'mouse' || event.button !== 0 || entry.takenAt !== null) return
    origin.current = { x: event.clientX, entry }
    event.currentTarget.setPointerCapture(event.pointerId)
  }
  const moveDrag = (event: PointerEvent<HTMLButtonElement>) => {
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

  /** The width of a block, cut at the end of the day. */
  const lenOf = (start: number, length: number) =>
    `${(Math.max(0, Math.min(length, range.to - start)) / span) * 100}%`
  const stateOf = (e: EntryRow) =>
    out?.has(e.id)
      ? 'out'
      : e.takenAt !== null || (e.kind === 'break' && e.skippedAt != null)
        ? 'taken'
        : 'open'
  const said = (name: string, e: EntryRow, start: number) =>
    `${name}, ${wordFor(e.kind)}, ${formatTime(start)}${
      e.takenAt !== null ? `. Taken ${formatTime(minuteOfDay(e.takenAt))}` : ''
    }${e.takenAt === null && stateOf(e) === 'taken' ? '. Done' : ''}${
      stateOf(e) === 'out' ? '. Out now' : ''
    }${e.locked ? '. Kept' : ''}`
  const marker = (e: EntryRow) => (stateOf(e) === 'taken' ? <Icon name="check" size="sm" /> : null)

  return (
    <div className="fx-timeline" data-dragging={drag ? 'true' : undefined}>
      {/* The key is first: the list can be long, and the key is needed from the top. */}
      <p className="fx-timeline__legend" aria-hidden="true">
        <span data-key="shift">Shift</span>
        <span data-key="break">Break</span>
        <span data-key="meal">Meal</span>
        <span data-key="out">Out now</span>
        <span data-key="taken">Done</span>
        <span data-key="spike">Spike</span>
      </p>
      <div className="fx-timeline__pane">
        {/* The hours: their own strip, moved sideways with the timeline but never scrolled down. */}
        <div className="fx-timeline__axis" aria-hidden="true">
          <span className="fx-timeline__corner" />
          <div className="fx-timeline__axis-pan" ref={axisPan}>
            <div className="fx-timeline__grid" style={grid}>
              <div className="fx-timeline__track">
                {marks.map((m) => (
                  <span key={m} className="fx-timeline__hour" style={at(percent(m, range))}>
                    {formatHourShort(m)}
                  </span>
                ))}
                {showNow ? (
                  <span className="fx-timeline__nowtag" style={at(percent(nowMin, range))}>
                    {formatTime(nowMin)}
                  </span>
                ) : null}
              </div>
            </div>
          </div>
        </div>
        {/* Up and down is this pane; sideways is the one inside it. A swipe moves one or the other,
          never both, so the timeline cannot drift. */}
        <div className="fx-timeline__scroll" ref={scroller}>
          <div className="fx-timeline__body">
            <ul className="fx-timeline__names" aria-hidden="true">
              {carried.map((c) => (
                <li key={`from-${c.id}`} className="fx-timeline__who">
                  <span>
                    {c.name}
                    <span className="fx-timeline__sub">Until {formatTime(c.endMin)}</span>
                  </span>
                </li>
              ))}
              {byArrival(members).map((m) => {
                const hours = working(m)
                return (
                  <li key={m.id} className="fx-timeline__who">
                    {hours.endMin > range.to ? (
                      <span>
                        {m.name}
                        <span className="fx-timeline__sub">
                          Until {formatTime(hours.endMin % DAY)}
                        </span>
                      </span>
                    ) : (
                      m.name
                    )}
                  </li>
                )
              })}
            </ul>
            <div className="fx-timeline__pan" ref={pan} onScroll={follow}>
              <div className="fx-timeline__grid" style={grid}>
                <ul className="fx-timeline__rows" aria-label="Breaks and meals by person">
                  {carried.map((c, i) => (
                    <li key={`from-${c.id}`} className="fx-timeline__row">
                      <span className="fx-visually-hidden">
                        {c.name}. Until {formatTime(c.endMin)}
                      </span>
                      <div
                        className="fx-timeline__track"
                        ref={i === 0 && !members[0] ? track : undefined}
                      >
                        <span
                          className="fx-timeline__shift"
                          data-continues="before"
                          style={
                            {
                              '--from': '0%',
                              '--to': `${percent(c.endMin, range)}%`,
                            } as CSSProperties
                          }
                        />
                        {c.entries.map((e) => (
                          <span
                            key={e.id}
                            role="img"
                            aria-label={said(c.name, e, e.startMin)}
                            className="fx-timeline__block"
                            data-kind={e.kind}
                            data-state={stateOf(e)}
                            data-readonly="true"
                            style={
                              {
                                ...at(percent(e.startMin, range)),
                                '--len': lenOf(e.startMin, e.lengthMin),
                              } as CSSProperties
                            }
                          >
                            {marker(e)}
                          </span>
                        ))}
                      </div>
                    </li>
                  ))}
                  {byArrival(members).map((m, i) => {
                    const hours = working(m)
                    const mine = entries.filter((e) => e.shiftId === m.id && e.startMin < range.to)
                    const runsOn = hours.endMin > range.to
                    return (
                      <li key={m.id} className="fx-timeline__row">
                        <span className="fx-visually-hidden">
                          {m.name}
                          {runsOn ? `. Until ${formatTime(hours.endMin % DAY)}` : ''}
                        </span>
                        <div className="fx-timeline__track" ref={i === 0 ? track : undefined}>
                          <span
                            className="fx-timeline__shift"
                            data-away={m.callOut ? 'true' : undefined}
                            data-continues={runsOn ? 'after' : undefined}
                            style={
                              {
                                '--from': `${percent(hours.startMin, range)}%`,
                                '--to': `${percent(Math.min(hours.endMin, range.to), range)}%`,
                              } as CSSProperties
                            }
                          ></span>
                          {mine.map((e) => {
                            const dragging = drag?.id === e.id
                            const start = dragging ? drag.startMin : e.startMin
                            return (
                              <button
                                key={e.id}
                                type="button"
                                className="fx-timeline__block"
                                data-kind={e.kind}
                                data-state={stateOf(e)}
                                data-dragging={dragging ? 'true' : undefined}
                                style={
                                  {
                                    ...at(percent(start, range)),
                                    '--len': lenOf(start, e.lengthMin),
                                  } as CSSProperties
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
                                <span className="fx-visually-hidden">{said(m.name, e, start)}</span>
                                {marker(e)}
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
                    {spikes
                      .filter((s) => s.to > range.from && s.from < range.to)
                      .map((s) => (
                        <span
                          key={s.from}
                          className="fx-timeline__spike"
                          style={
                            {
                              '--from': `${percent(s.from, range)}%`,
                              '--to': `${percent(s.to, range)}%`,
                            } as CSSProperties
                          }
                        />
                      ))}
                  </div>
                </div>
                <div className="fx-timeline__overlay" data-top="true" aria-hidden="true">
                  <div className="fx-timeline__track">
                    {showNow ? (
                      <span className="fx-timeline__now" style={at(percent(nowMin, range))} />
                    ) : null}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
