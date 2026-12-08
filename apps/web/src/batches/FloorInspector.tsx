import { Button } from '../design/Button'
import { Icon } from '../design/Icon'
import { Text } from '../design/Text'
import { formatTime } from '../design/time'
import type { EntryRow } from '../schedule/model'
import type { Member } from '../team/roster'
import type { FloorInfo } from './floor'
import type { Log } from './log'
import type { NeedItem } from './needs'
import { formatElapsed } from './timer'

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
}) {
  return (
    <section aria-label="Needs you" className="fx-panel__section">
      <Text as="h2" variant="caption" className="fx-panel__title">
        Needs you{props.items.length > 0 ? ` (${props.items.length})` : ''}
      </Text>
      {props.items.length === 0 ? (
        <Text tone="graphite">Nothing needs anyone right now.</Text>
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
  skip: (entry: EntryRow) => void
  back: (entry: EntryRow) => void
  earlyOut: (() => void) | null
  calledOut: (() => void) | null
  earlier: () => void
  later: () => void
  discard: () => void
}
/** The person picked on the grid: their day at a glance, and everything that can be done for them. */
export function SelectedPanel(props: {
  member: Member
  info: FloorInfo
  /** Elapsed milliseconds of their running timer, or null. */
  timerMs: number | null
  today: boolean
  actions: SelectedActions
  compact?: boolean
}) {
  const { member, info, actions } = props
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
  return (
    <section
      aria-label={`${member.name}`}
      className="fx-panel__section fx-selected"
      data-compact={props.compact ? 'true' : undefined}
    >
      <div className="fx-selected__head">
        <Text as="h2" variant="title2" className="fx-selected__name">
          {member.name}
        </Text>
        {info.line ? (
          <Text tone="graphite" className="fx-selected__line">
            {info.line.text}
          </Text>
        ) : null}
      </div>
      <div role="group" aria-label={`${member.name}'s day`} className="fx-facts">
        {info.entries.map((e) => (
          <span
            key={e.id}
            className="fx-fact"
            data-done={e.takenAt !== null || (e.kind === 'break' && e.skippedAt != null)}
          >
            <span className="fx-fact__label">{kindWord(e.kind)}</span>
            <span className="fx-fact__time">
              {formatTime(e.startMin)}
              {e.takenAt !== null ? <Icon name="check" size="sm" /> : null}
              {e.takenAt !== null ? <span className="fx-visually-hidden">taken</span> : null}
              {e.takenAt === null && e.kind === 'break' && e.skippedAt != null ? (
                <Icon name="close" size="sm" />
              ) : null}
              {e.takenAt === null && e.kind === 'break' && e.skippedAt != null ? (
                <span className="fx-visually-hidden">skipped</span>
              ) : null}
            </span>
          </span>
        ))}
        <span className="fx-fact">
          <span className="fx-fact__label">Shift ends</span>
          <span className="fx-fact__time">{formatTime(info.endMin)}</span>
        </span>
      </div>
      {props.timerMs !== null ? (
        <div className="fx-selected__timer">
          <span className="fx-selected__clock" aria-hidden="true">
            {formatElapsed(props.timerMs)}
          </span>
          <span className="fx-visually-hidden">Timing {formatElapsed(props.timerMs)}</span>
        </div>
      ) : null}
      <div className="fx-actions">
        {props.timerMs !== null ? (
          <Button variant="primary" onClick={actions.stop}>
            Stop timer
          </Button>
        ) : (
          <Button variant={due || out ? 'secondary' : 'primary'} onClick={actions.start}>
            Start timer
          </Button>
        )}
        {out ? (
          <Button variant="primary" onClick={() => actions.back(out)}>
            Back from {out.kind}
          </Button>
        ) : sendTarget ? (
          <Button variant={due ? 'primary' : 'secondary'} onClick={() => actions.send(sendTarget)}>
            Send {kindWord(sendTarget.kind)}
          </Button>
        ) : null}
        {actions.earlyOut ? (
          <Button variant="secondary" onClick={actions.earlyOut}>
            Early Out
          </Button>
        ) : null}
        {actions.calledOut ? (
          <Button variant="secondary" onClick={actions.calledOut}>
            Called out
          </Button>
        ) : null}
        {open.flatMap((e) => [
          <Button key={`${e.id}-a`} variant="quiet" onClick={() => actions.already(e)}>
            {kindWord(e.kind)}
            {when(e)} already taken
          </Button>,
          // A meal is never optional, so only a break can be skipped.
          e.kind === 'break' ? (
            <Button key={`${e.id}-s`} variant="quiet" onClick={() => actions.skip(e)}>
              Skip {e.kind}
              {when(e)}
            </Button>
          ) : null,
        ])}
        {props.today
          ? info.entries
              .filter((e) => e.kind === 'break' && e.skippedAt != null && e.takenAt === null)
              .map((e) => (
                <Button key={`${e.id}-t`} variant="quiet" onClick={() => actions.already(e)}>
                  {kindWord(e.kind)} was taken
                </Button>
              ))
          : null}
        {props.timerMs !== null ? (
          <>
            <Button variant="quiet" onClick={actions.earlier}>
              Started a minute earlier
            </Button>
            <Button variant="quiet" onClick={actions.later}>
              Started a minute later
            </Button>
            <Button variant="quiet" onClick={actions.discard}>
              Discard this timer
            </Button>
          </>
        ) : null}
      </div>
    </section>
  )
}
/** The day's batches in a line, with the way into the full log. */
export function BatchSummary(props: { log: Log; running: number; onOpenLog: () => void }) {
  return (
    <section aria-label="Batches today" className="fx-panel__section">
      <Text as="h2" variant="caption" className="fx-panel__title">
        Batches today
      </Text>
      <Text data>
        {props.running} timing, {props.log.finished} done
        {props.log.averageMs !== null ? `, average ${formatElapsed(props.log.averageMs)}` : ''}
        {props.log.over > 0 ? `, ${props.log.over} over 30` : ''}
      </Text>
      <Button variant="quiet" onClick={props.onOpenLog}>
        Open the log
      </Button>
    </section>
  )
}
