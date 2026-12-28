import { type CSSProperties, type PointerEvent, useEffect, useRef, useState } from 'react'
import { minuteOfDay } from '../batches/log'
import { Button } from '../design/Button'
import { addDays } from '../design/date'
import { GlassGroupFace } from '../design/glass/group'
import { Icon } from '../design/Icon'
import { IconButton } from '../design/IconButton'
import { formatHourShort, formatTime } from '../design/time'
import { type Member, working } from '../team/roster'
import { type BlockTint, GlassBlock } from './GlassBlock'
import type { EntryRow } from './model'
import {
  byArrival,
  type Carried,
  clampWindow,
  dragTo,
  firstWindow,
  hourMarks,
  percent,
  type Range,
  WINDOW_MIN,
  WINDOW_STEP_MIN,
} from './span'
import './timeline.css'
export interface TimelineProps {
  /** The day shown, so a midnight on the hours can say which day it starts. */
  date: string
  members: readonly Member[]
  entries: readonly EntryRow[]
  /** People from the day before who are still working after midnight. */
  carried: readonly Carried[]
  /** How far the arrows can go, from the evening before to the morning after. */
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
const DRAG_PX = 4
const wordFor = (kind: 'break' | 'meal') => (kind === 'break' ? 'Break, 15 min' : 'Meal, 30 min')
const at = (value: number) => ({ '--at': `${value}%` }) as CSSProperties
const weekday = (date: string, days: number) =>
  new Date(`${addDays(date, days)}T12:00:00`).toLocaleDateString('en-US', { weekday: 'short' })
/**
 * People down the side, eight hours across. The arrows move the hours earlier or later, past
 * midnight either way, so a night shift reads as one bar. Open any block to change it; with a
 * mouse, drag it to move it. Only the people scroll, up and down; the hours never slide on their
 * own.
 */
export function Timeline({
  date,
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
  // The block being pressed: it is the library's lens until it settles after being let go.
  const [held, setHeld] = useState<string | null>(null)
  const origin = useRef<{ x: number; entry: EntryRow } | null>(null)
  const justDragged = useRef(false)
  const [from, setFrom] = useState(() => firstWindow(members, range, nowMin, carried))
  // Focus: the timeline alone, over the whole screen, for a small tablet or an open iPhone Duo.
  const [focus, setFocus] = useState(false)
  const focusButton = useRef<HTMLButtonElement | null>(null)
  useEffect(() => {
    if (!focus) return
    // Everything behind it is out of reach while it is open, and Escape brings it all back.
    const behind = [
      ...document.querySelectorAll<HTMLElement>(
        '.fx-shell__header, .fx-side, .fx-tabs, .fx-schedule__side, .fx-schedule__hint, .fx-skip',
      ),
    ]
    for (const el of behind) el.inert = true
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('.fx-scrim')) setFocus(false)
    }
    document.addEventListener('keydown', onKey)
    const lock = document.documentElement.style.overflow
    document.documentElement.style.overflow = 'hidden'
    return () => {
      for (const el of behind) el.inert = false
      document.removeEventListener('keydown', onKey)
      document.documentElement.style.overflow = lock
      focusButton.current?.focus()
    }
  }, [focus])
  // A new day opens where it should again, and so does one whose first start arrives later (the
  // night crew from the day before loads a moment after the day itself). Moving with the arrows
  // is kept otherwise, even as the minutes go by.
  const firstStart = Math.min(
    ...members.map((m) => working(m).startMin),
    ...carried.map((c) => c.startMin),
    Number.POSITIVE_INFINITY,
  )
  // biome-ignore lint/correctness/useExhaustiveDependencies: only when the day or its first start changes
  useEffect(() => setFrom(firstWindow(members, range, nowMin, carried)), [date, firstStart])
  const start = clampWindow(from, range)
  const view: Range = { from: start, to: Math.min(range.to, start + WINDOW_MIN) }
  const span = view.to - view.from
  const marks = hourMarks(view)
  const showNow = nowMin !== null && nowMin >= view.from && nowMin <= view.to
  const earlier = start > range.from
  const later = view.to < range.to
  const move = (by: number) => setFrom(clampWindow(start + by, range))
  /** Only what can be seen: anything that overlaps the hours shown. */
  const inView = (s: number, len: number) => s + len > view.from && s < view.to
  /** Where a block sits and how long it is, cut at the edges of the hours shown. */
  const place = (s: number, len: number) => {
    const a = Math.max(s, view.from)
    const b = Math.min(s + len, view.to)
    return { ...at(percent(a, view)), '--len': `${(Math.max(0, b - a) / span) * 100}%` }
  }
  const bar = (s: number, e: number) =>
    ({
      '--from': `${percent(s, view)}%`,
      '--to': `${percent(e, view)}%`,
    }) as CSSProperties
  const cut = (s: number, e: number) =>
    s < view.from ? 'before' : e > view.to ? 'after' : undefined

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
    const startMin = dragTo(o.entry.startMin, (dx / width) * span, o.entry.lengthMin, view)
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
  const stateOf = (e: EntryRow) =>
    out?.has(e.id)
      ? 'out'
      : e.takenAt !== null || (e.kind === 'break' && e.skippedAt != null)
        ? 'taken'
        : 'open'
  const said = (name: string, e: EntryRow, s: number) =>
    `${name}, ${wordFor(e.kind)}, ${formatTime(s)}${
      e.takenAt !== null ? `. Taken ${formatTime(minuteOfDay(e.takenAt))}` : ''
    }${e.takenAt === null && stateOf(e) === 'taken' ? '. Done' : ''}${
      stateOf(e) === 'out' ? '. Out now' : ''
    }${e.locked ? '. Kept' : ''}`
  const tintOf = (e: EntryRow): BlockTint => {
    const state = stateOf(e)
    if (state === 'out') return 'out'
    if (state === 'taken') return e.kind === 'meal' ? 'meal-taken' : 'taken'
    return e.kind === 'meal' ? 'meal' : 'break'
  }
  const marker = (e: EntryRow) => (stateOf(e) === 'taken' ? <Icon name="check" size="sm" /> : null)
  const people = byArrival(members)

  return (
    <div
      className="fx-timeline"
      data-dragging={drag ? 'true' : undefined}
      data-focus={focus ? 'true' : undefined}
      role="region"
      aria-label="Timeline"
    >
      {/* The key is first: the list can be long, and the key is needed from the top. */}
      <div className="fx-timeline__head">
        <p className="fx-timeline__legend" aria-hidden="true">
          <span data-key="shift">Shift</span>
          <span data-key="break">Break</span>
          <span data-key="meal">Meal</span>
          <span data-key="out">Out now</span>
          <span data-key="taken">Done</span>
          <span data-key="spike">Spike</span>
        </p>
        {/* Earlier and later, two hours a tap, past midnight either way. */}
        <div className="fx-timeline__steps">
          <GlassGroupFace>
            <Button
              ref={focusButton}
              variant="quiet"
              className="fx-timeline__focus"
              aria-pressed={focus}
              onClick={() => setFocus((on) => !on)}
            >
              {focus ? 'Done' : 'Focus'}
            </Button>
            {/* Back to where it opened, once the arrows have moved it away. */}
            {nowMin !== null &&
            start !== clampWindow(firstWindow(members, range, nowMin, carried), range) ? (
              <Button
                variant="quiet"
                className="fx-timeline__now-button"
                onClick={() => setFrom(firstWindow(members, range, nowMin, carried))}
              >
                Now
              </Button>
            ) : null}
            <IconButton
              icon="chevron-left"
              label="Earlier hours"
              disabled={!earlier}
              onClick={() => move(-WINDOW_STEP_MIN)}
            />
            <IconButton
              icon="chevron-right"
              label="Later hours"
              disabled={!later}
              onClick={() => move(WINDOW_STEP_MIN)}
            />
          </GlassGroupFace>
        </div>
      </div>
      <div className="fx-timeline__pane">
        <div className="fx-timeline__axis">
          <span className="fx-timeline__corner" />
          <div className="fx-timeline__track" aria-hidden="true">
            {/* The hour at the right edge is the next window's first; its label would run into the
                arrows. */}
            {marks
              .filter((m) => m < view.to)
              .map((m) => (
                <span
                  key={m}
                  className="fx-timeline__hour"
                  data-midnight={m % DAY === 0 ? 'true' : undefined}
                  style={at(percent(m, view))}
                >
                  {m % DAY === 0 ? `${weekday(date, Math.floor(m / DAY))} 12a` : formatHourShort(m)}
                </span>
              ))}
            {showNow ? (
              <span className="fx-timeline__nowtag" style={at(percent(nowMin, view))}>
                {formatTime(nowMin)}
              </span>
            ) : null}
          </div>
        </div>
        <p className="fx-visually-hidden" aria-live="polite">
          Showing {formatTime(view.from)} to {formatTime(view.to)}
        </p>
        {/* Only up and down: the hours move with the arrows, never with a swipe. */}
        <div className="fx-timeline__scroll">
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
              {people.map((m) => {
                const hours = working(m)
                return (
                  <li key={m.id} className="fx-timeline__who">
                    {hours.endMin > DAY ? (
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
            <div className="fx-timeline__grid">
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
                      {inView(c.startMin, c.endMin - c.startMin) ? (
                        <span
                          className="fx-timeline__shift"
                          data-continues={cut(c.startMin, c.endMin)}
                          style={bar(c.startMin, c.endMin)}
                        />
                      ) : null}
                      {c.entries
                        .filter((e) => inView(e.startMin, e.lengthMin))
                        .map((e) => (
                          <span
                            key={e.id}
                            role="img"
                            aria-label={said(c.name, e, e.startMin)}
                            className="fx-timeline__block"
                            data-kind={e.kind}
                            data-state={stateOf(e)}
                            data-readonly="true"
                            style={place(e.startMin, e.lengthMin) as CSSProperties}
                          >
                            {marker(e)}
                          </span>
                        ))}
                    </div>
                  </li>
                ))}
                {people.map((m, i) => {
                  const hours = working(m)
                  const mine = entries.filter((e) => e.shiftId === m.id)
                  return (
                    <li key={m.id} className="fx-timeline__row">
                      <span className="fx-visually-hidden">
                        {m.name}
                        {hours.endMin > DAY ? `. Until ${formatTime(hours.endMin % DAY)}` : ''}
                      </span>
                      <div className="fx-timeline__track" ref={i === 0 ? track : undefined}>
                        {inView(hours.startMin, hours.endMin - hours.startMin) ? (
                          <span
                            className="fx-timeline__shift"
                            data-away={m.callOut ? 'true' : undefined}
                            data-continues={cut(hours.startMin, hours.endMin)}
                            style={bar(hours.startMin, hours.endMin)}
                          />
                        ) : null}
                        {mine.map((e) => {
                          const dragging = drag?.id === e.id
                          const s = dragging ? drag.startMin : e.startMin
                          if (!inView(s, e.lengthMin)) return null
                          return (
                            <button
                              key={e.id}
                              type="button"
                              className="fx-timeline__block"
                              data-kind={e.kind}
                              data-state={stateOf(e)}
                              data-dragging={dragging ? 'true' : undefined}
                              style={place(s, e.lengthMin) as CSSProperties}
                              onPointerDown={(ev) => {
                                setHeld(e.id)
                                startDrag(ev, e)
                              }}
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
                              {held === e.id ? (
                                <GlassBlock
                                  key={tintOf(e)}
                                  tint={tintOf(e)}
                                  shift={
                                    inView(hours.startMin, hours.endMin - hours.startMin)
                                      ? bar(hours.startMin, hours.endMin)
                                      : null
                                  }
                                  away={m.callOut}
                                  at={s}
                                  onSettled={() => setHeld((id) => (id === e.id ? null : id))}
                                />
                              ) : null}
                              <span className="fx-visually-hidden">{said(m.name, e, s)}</span>
                              {marker(e)}
                              {dragging ? (
                                <span className="fx-timeline__tip" aria-hidden="true">
                                  {formatTime(s)}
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
                    .filter((sp) => sp.to > view.from && sp.from < view.to)
                    .map((sp) => (
                      <span
                        key={sp.from}
                        className="fx-timeline__spike"
                        style={bar(sp.from, sp.to)}
                      />
                    ))}
                </div>
              </div>
              <div className="fx-timeline__overlay" data-top="true" aria-hidden="true">
                <div className="fx-timeline__track">
                  {showNow ? (
                    <span className="fx-timeline__now" style={at(percent(nowMin, view))} />
                  ) : null}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
