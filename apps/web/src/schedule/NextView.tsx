import { useState } from 'react'
import { minuteOfDay } from '../batches/log'
import { Icon } from '../design/Icon'
import { formatTime } from '../design/time'
import { type Member, working } from '../team/roster'
import { awayNow } from './due'
import { type EntryRow, isDone } from './model'

/** How far back the list looks, so a break or meal that just went by is still in sight. */
export const LOOK_BACK_MIN = 30
/** How far ahead it looks. */
export const LOOK_AHEAD_MIN = 120

export type ItemState = 'coming' | 'done' | 'out' | 'missed-meal' | 'lapsed'
export interface Item {
  entry: EntryRow
  member: Member
  state: ItemState
  /** When they are due back, while out. */
  back: number | null
}
/**
 * Who goes when around now: everything from the last half hour and the next two hours, or the whole
 * day. A meal not taken is kept however long ago it was, until they go home; so is anyone still out.
 */
export function nextItems(
  members: readonly Member[],
  entries: readonly EntryRow[],
  nowMin: number,
  now: number,
  whole = false,
): Item[] {
  const byId = new Map(members.map((m) => [m.id, m]))
  const out = new Map(awayNow(members, entries, now).map((a) => [a.entry.id, a]))
  const items: Item[] = []
  for (const entry of entries) {
    const member = byId.get(entry.shiftId)
    if (!member) continue
    const away = out.get(entry.id)
    const past = entry.startMin < nowMin
    const state: ItemState = away
      ? 'out'
      : isDone(entry)
        ? 'done'
        : !past
          ? 'coming'
          : entry.kind === 'meal'
            ? 'missed-meal'
            : 'lapsed'
    // Gone home: nothing of theirs is still to look at.
    const gone = working(member).endMin <= nowMin
    const keep = whole
      ? true
      : past
        ? entry.startMin >= nowMin - LOOK_BACK_MIN ||
          (state === 'missed-meal' && !gone) ||
          state === 'out'
        : entry.startMin <= nowMin + LOOK_AHEAD_MIN
    if (!keep) continue
    const back = away ? minuteOfDay(away.since) + entry.lengthMin : null
    items.push({ entry, member, state, back })
  }
  return items
}
const word = (kind: 'break' | 'meal') => (kind === 'break' ? 'Break' : 'Meal')

/**
 * What is about to happen, in time order: the last half hour, a line for now, and the next two
 * hours. A meal not taken stays at the top until it is, since meals are policy; a break that went
 * by unmarked is only struck through, as on the Floor, and drops off after the half hour.
 */
export function NextView(props: {
  members: readonly Member[]
  entries: readonly EntryRow[]
  nowMin: number
  /** Now, in epoch milliseconds, to tell who is out right now. */
  now: number
  onOpen: (entry: EntryRow) => void
}) {
  const [whole, setWhole] = useState(false)
  const { nowMin } = props
  const items = nextItems(props.members, props.entries, nowMin, props.now, whole)
  const byTime = (list: Item[]) => {
    const groups = new Map<number, Item[]>()
    for (const it of [...list].sort(
      (a, b) =>
        a.entry.startMin - b.entry.startMin ||
        a.entry.kind.localeCompare(b.entry.kind) ||
        a.member.name.localeCompare(b.member.name),
    )) {
      const g = groups.get(it.entry.startMin)
      if (g) g.push(it)
      else groups.set(it.entry.startMin, [it])
    }
    return [...groups.entries()]
  }
  const before = byTime(items.filter((it) => it.entry.startMin < nowMin))
  const after = byTime(items.filter((it) => it.entry.startMin >= nowMin))
  const row = (at: number, list: Item[], past: boolean) => (
    <li key={at} className="fx-next2__row" data-past={past ? 'true' : undefined}>
      <span className="fx-next2__time">{formatTime(at)}</span>
      <ul className="fx-next2__items">
        {list.map((it) => (
          <li key={it.entry.id}>
            <button
              type="button"
              className="fx-next2__item"
              data-state={it.state}
              onClick={() => props.onOpen(it.entry)}
            >
              <span className="fx-next2__pill" data-kind={it.entry.kind}>
                {word(it.entry.kind)}
              </span>
              <span className="fx-next2__name">{it.member.name}</span>
              {it.state === 'done' ? (
                <span className="fx-next2__tag" data-tone="done">
                  <Icon name="check" size="sm" />
                  <span className="fx-visually-hidden">done</span>
                </span>
              ) : it.state === 'out' && it.back !== null ? (
                <span className="fx-next2__tag" data-tone="out">
                  Back {formatTime(it.back)}
                </span>
              ) : it.state === 'missed-meal' ? (
                <span className="fx-next2__tag" data-tone="over">
                  Not taken
                </span>
              ) : null}
            </button>
          </li>
        ))}
      </ul>
    </li>
  )
  return (
    <section className="fx-next2" aria-label={whole ? 'The whole day' : 'Next 2 hours'}>
      {before.length > 0 ? (
        <>
          <h2 className="fx-eyebrow fx-next2__head">
            {whole ? 'Earlier today' : `Last ${LOOK_BACK_MIN} minutes`}
          </h2>
          <ul className="fx-next2__list">{before.map(([at, list]) => row(at, list, true))}</ul>
        </>
      ) : null}
      <p className="fx-next2__now">
        <span>Now {formatTime(nowMin)}</span>
      </p>
      {after.length > 0 ? (
        <ul className="fx-next2__list">{after.map(([at, list]) => row(at, list, false))}</ul>
      ) : (
        <p className="fx-next2__empty">
          {whole ? 'Nothing more today.' : 'Nothing in the next 2 hours.'}
        </p>
      )}
      <button
        type="button"
        className="fx-next2__more"
        aria-expanded={whole}
        onClick={() => setWhole((w) => !w)}
      >
        {whole ? 'Show the next 2 hours' : 'Show the whole day'}
        <Icon name={whole ? 'chevron-up' : 'chevron-down'} size="sm" />
      </button>
    </section>
  )
}
