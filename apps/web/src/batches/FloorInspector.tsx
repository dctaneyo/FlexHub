import { useState } from 'react'
import { Button } from '../design/Button'
import { Icon } from '../design/Icon'
import { Sheet } from '../design/Sheet'
import { Text } from '../design/Text'
import { formatTime } from '../design/time'
import type { EntryRow } from '../schedule/model'
import { centerName } from '../team/centers'
import type { Member } from '../team/roster'
import { stintText, supportingNow } from '../team/support'
import type { FloorInfo } from './floor'
import { useLimits } from './limits'
import type { NeedItem } from './needs'
import { ShiftStrip } from './ShiftStrip'
import type { TileView } from './tileView'
import { statusOf, statusWord } from './timer'

const kindWord = (kind: 'break' | 'meal') => (kind === 'break' ? 'Break' : 'Meal')
const ACTION_LABEL: Record<NeedItem['action'], string> = {
  'send-meal': 'Send Meal',
  'send-break': 'Send Break',
  stop: 'Stop',
  back: 'Back',
}
/** Who needs something done now, each with the one button that does it. */
export function NeedsList(props: {
  items: readonly NeedItem[]
  onAct: (item: NeedItem) => void
  onSelect: (member: Member) => void
  /** Without its heading, for a tab that already says it. */
  bare?: boolean
}) {
  return (
    <section aria-label="Needs you" className="fx-panel__section">
      {props.bare ? null : (
        <Text as="h2" variant="caption" className="fx-panel__title">
          Needs you{props.items.length > 0 ? ` (${props.items.length})` : ''}
        </Text>
      )}
      {props.items.length === 0 ? (
        <Text tone="graphite">All caught up.</Text>
      ) : (
        <ul className="fx-needs">
          {props.items.map((item) => (
            <li key={`${item.member.id}-${item.action}`} className="fx-need" data-tone={item.tone}>
              <button
                type="button"
                className="fx-need__who"
                onClick={() => props.onSelect(item.member)}
              >
                <strong>{item.member.name}</strong>
                <span>{item.text}</span>
              </button>
              <Button
                variant={item.tone === 'over' ? 'primary' : 'secondary'}
                aria-label={`${ACTION_LABEL[item.action]} for ${item.member.name}`}
                onClick={() => props.onAct(item)}
              >
                {ACTION_LABEL[item.action]}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
export interface SelectedActions {
  start: () => void
  stop: () => void
  send: (entry: EntryRow) => void
  already: (entry: EntryRow) => void
  /** Send a meal, or record that it happened, for someone who needs one and has none on the schedule. */
  addMeal: ((already: boolean) => void) | null
  back: (entry: EntryRow) => void
  earlyOut: (() => void) | null
  calledOut: (() => void) | null
  earlier: () => void
  later: () => void
  discard: () => void
  /** For someone brought in from another work center: send them back. */
  stopHelping: (() => void) | null
  /** For a Fulfillment team member: choose a work center to go and support. */
  support: (() => void) | null
  /** For someone supporting another work center now: bring them back to Fulfillment. */
  endSupport: (() => void) | null
}
/**
 * The person picked on the grid, most important first: what comes next with the button that does
 * it, then their day as a strip, then everything else behind More.
 */
export function SelectedPanel(props: {
  member: Member
  info: FloorInfo
  /** Elapsed milliseconds of their running timer, or null. */
  timerMs: number | null
  today: boolean
  actions: SelectedActions
  /** What the tile shows: the shift, what comes next, and the marks for the strip. */
  view: TileView
  /** Minutes into the day for the tick on the strip, or null on another day. */
  nowMin: number | null
  /** Whether their shift, break and meal can be changed here. Not for the night before's crew. */
  editable: boolean
  onChangeShift: () => void
  onChangeEntry: (kind: 'break' | 'meal', entry: EntryRow | null) => void
  /** Without the name on top, for a sheet that already has it as its title. */
  bare?: boolean
  /** In a sheet, More opens a sheet of its own on top instead of making this one longer. */
  moreInSheet?: boolean
}) {
  const { member, info, actions, view } = props
  const limits = useLimits()
  const [more, setMore] = useState(false)
  const next = props.today ? info.next : null
  const out = props.today ? info.away : null
  // A meal planned long ago and never taken still gets its Send button, and counts as due.
  const owedMeal = props.today ? (info.missed.find((e) => e.kind === 'meal') ?? null) : null
  const sendTarget = owedMeal ?? next
  const due = info.line?.kind === 'due' || info.compliance !== null || owedMeal !== null
  // Everything still open, from a missed one to the next one coming.
  const open = props.today ? [...info.missed, ...(next ? [next] : [])] : []
  const clash = (kind: 'break' | 'meal') => open.filter((e) => e.kind === kind).length > 1
  const when = (e: EntryRow) => (clash(e.kind) ? ` ${formatTime(e.startMin)}` : '')
  const running = props.timerMs !== null
  const status = running ? statusOf(props.timerMs ?? 0, limits) : null
  // The headline: the one thing that comes next. While timing the clock stays on the tile only.
  const head = running
    ? { text: 'Timing', sub: statusWord(status ?? 'ok', limits) }
    : props.today
      ? view.next
      : { text: view.range, sub: '' }
  const primary = !running && !(due || out) && !(sendTarget && due)
  const entryFor = (kind: 'break' | 'meal') => info.entries.find((e) => e.kind === kind) ?? null
  const stints = member.support ?? []
  const supporting = supportingNow(stints)
  const pastStints = stints.filter((s) => s.to !== null)
  // Supporting with nothing to do here yet: no empty pane under the way back.
  const nextEmpty =
    supporting !== null &&
    !running &&
    !out &&
    !head.text &&
    !sendTarget &&
    !actions.addMeal &&
    open.length === 0
  const changeable = props.editable
    ? view.slots.filter((slot) => slot.state !== 'none').map((slot) => slot.kind)
    : []
  const moreWords = [
    props.editable ? 'Change shift' : '',
    actions.support ? 'Off batches' : '',
    actions.earlyOut ? 'Early out' : '',
    actions.calledOut ? 'Called out' : '',
    running ? 'Adjust the timer' : '',
  ].filter(Boolean)
  // Everything else, as one list. Picking one in a sheet of its own closes that sheet first.
  const items: MoreItem[] = [
    ...(props.editable
      ? [
          { label: 'Change shift', onSelect: props.onChangeShift },
          { label: 'Change work center', onSelect: props.onChangeShift },
        ]
      : []),
    ...changeable.map((kind) => {
      const entry = entryFor(kind)
      return {
        label: `${entry ? 'Change' : 'Add'} ${kind}`,
        onSelect: () => props.onChangeEntry(kind, entry),
      }
    }),
    ...(actions.stopHelping ? [{ label: 'Stop helping', onSelect: actions.stopHelping }] : []),
    ...(actions.support
      ? [
          {
            label: supporting ? 'Switch to something else…' : 'Off batches…',
            onSelect: actions.support,
          },
        ]
      : []),
    ...(actions.earlyOut ? [{ label: 'Early out', onSelect: actions.earlyOut }] : []),
    ...(actions.calledOut
      ? [{ label: 'Called out', onSelect: actions.calledOut, danger: true }]
      : []),
    ...(running
      ? [
          { label: 'Started a minute earlier', onSelect: actions.earlier, stay: true },
          { label: 'Started a minute later', onSelect: actions.later, stay: true },
          { label: 'Discard this timer', onSelect: actions.discard, danger: true },
        ]
      : []),
  ]
  return (
    <section aria-label={`${member.name}`} className="fx-panel__section fx-selected">
      <div className="fx-selected__head">
        {props.bare ? null : (
          <Text as="h2" variant="title2" className="fx-selected__name">
            {member.name}
          </Text>
        )}
        <span className="fx-selected__meta">
          {centerName(member.workCenter)} · {view.range}
        </span>
      </div>
      {supporting && actions.endSupport ? (
        <div className="fx-support" role="group" aria-label="Off batches">
          <span className="fx-eyebrow" aria-hidden="true">
            Off batches
          </span>
          <p className="fx-support__line">
            {stintText(stints[stints.length - 1] as (typeof stints)[number])}
          </p>
          <Button variant="primary" onClick={actions.endSupport}>
            Back to batches
          </Button>
        </div>
      ) : null}
      {nextEmpty ? null : (
        <div
          className="fx-next"
          role="group"
          aria-label={running || out ? 'Now' : 'Next'}
          data-status={status ?? undefined}
          data-tone={!running ? (view.next.tone ?? undefined) : undefined}
        >
          {head.text ? (
            <>
              <span className="fx-eyebrow" aria-hidden="true">
                {running || out ? 'Now' : props.today ? 'Next' : 'Shift'}
              </span>
              <p className="fx-next__line">
                <span className="fx-next__text">{head.text}</span>{' '}
                {head.sub ? <span className="fx-next__sub">{head.sub}</span> : null}
              </p>
            </>
          ) : null}
          <div className="fx-next__acts">
            {running ? (
              <Button variant="primary" onClick={actions.stop}>
                Stop timer
              </Button>
            ) : null}
            {!running && out ? (
              <Button variant="primary" onClick={() => actions.back(out)}>
                Back from {out.kind}
              </Button>
            ) : null}
            {!running && !out && sendTarget ? (
              <Button
                variant={due ? 'primary' : 'secondary'}
                onClick={() => actions.send(sendTarget)}
              >
                Send {kindWord(sendTarget.kind)}
              </Button>
            ) : null}
            {!running && !out && actions.addMeal ? (
              <Button
                variant={info.compliance ? 'primary' : 'secondary'}
                onClick={() => actions.addMeal?.(false)}
              >
                Send Meal
              </Button>
            ) : null}
            {!running && !supporting ? (
              <Button variant={primary ? 'primary' : 'secondary'} onClick={actions.start}>
                Start timer
              </Button>
            ) : null}
          </div>
          {open.length > 0 || actions.addMeal ? (
            <div className="fx-next__also">
              {/* Saying it already happened: words only, under the buttons that send them now. */}
              {open.map((e) => (
                <Button
                  key={`${e.id}-a`}
                  variant="quiet"
                  className="fx-plain-button"
                  onClick={() => actions.already(e)}
                >
                  Log {e.kind}
                  {when(e)}
                </Button>
              ))}
              {actions.addMeal ? (
                <Button
                  variant="quiet"
                  className="fx-plain-button"
                  onClick={() => actions.addMeal?.(true)}
                >
                  Log meal
                </Button>
              ) : null}
            </div>
          ) : null}
        </div>
      )}
      <div className="fx-day" role="group" aria-label={`${member.name}'s day`}>
        <span className="fx-eyebrow">Today</span>
        <ShiftStrip
          startMin={view.startMin}
          endMin={view.endMin}
          marks={view.marks}
          nowMin={props.nowMin}
          big
        />
        <ul className="fx-day__ticks">
          <li>{formatTime(view.startMin)}</li>
          {view.marks.map((m) => (
            <li key={`${m.kind}-${m.startMin}`} data-state={m.state}>
              {kindWord(m.kind)} {formatTime(m.startMin)}
              {m.state === 'taken' ? (
                <>
                  <Icon name="check" size="sm" />
                  <span className="fx-visually-hidden">done</span>
                </>
              ) : null}
            </li>
          ))}
          {view.marks.length === 0 && view.slots.some((x) => x.state === 'add') ? (
            <li>Not planned</li>
          ) : null}
          <li>{formatTime(view.endMin)}</li>
        </ul>
        {pastStints.length > 0 ? (
          <p className="fx-day__support">
            Off batches: {pastStints.map((s) => stintText(s)).join(', ')}
          </p>
        ) : null}
      </div>
      {items.length > 0 ? (
        <div className="fx-more">
          <button
            type="button"
            className="fx-more__toggle"
            aria-expanded={props.moreInSheet ? undefined : more}
            aria-haspopup={props.moreInSheet ? 'dialog' : undefined}
            onClick={() => setMore((open) => !open)}
          >
            <span className="fx-more__title">More</span>
            {more && !props.moreInSheet ? null : (
              <span className="fx-more__hint" aria-hidden="true">
                {moreWords.join(' · ')}
              </span>
            )}
            <Icon
              name={props.moreInSheet ? 'chevron-right' : more ? 'chevron-up' : 'chevron-down'}
              size="sm"
            />
          </button>
          {more && !props.moreInSheet ? <MoreList items={items} /> : null}
          {props.moreInSheet ? (
            <Sheet open={more} title={`More for ${member.name}`} onClose={() => setMore(false)}>
              <MoreList items={items} onPicked={() => setMore(false)} />
            </Sheet>
          ) : null}
        </div>
      ) : null}
    </section>
  )
}
interface MoreItem {
  label: string
  onSelect: () => void
  /** Red: it takes them off the day or throws something away. */
  danger?: boolean
  /** Small changes that may be made again at once, so the list stays open. */
  stay?: boolean
}
/** The rest of what can be done for someone, as one grouped list: a row each, words only. */
function MoreList(props: { items: readonly MoreItem[]; onPicked?: () => void }) {
  return (
    <ul className="fx-actlist">
      {props.items.map((item) => (
        <li key={item.label}>
          <button
            type="button"
            className="fx-actlist__row"
            data-tone={item.danger ? 'danger' : undefined}
            onClick={() => {
              if (!item.stay) props.onPicked?.()
              item.onSelect()
            }}
          >
            {item.label}
          </button>
        </li>
      ))}
    </ul>
  )
}
