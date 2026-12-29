import { type PointerEvent, useRef, useState } from 'react'
import { Button } from '../design/Button'
import { Icon } from '../design/Icon'
import { Sheet } from '../design/Sheet'
import { Stack } from '../design/Stack'
import { Text } from '../design/Text'
import type { Member } from '../team/roster'
import { shortName, supportingNow } from '../team/support'
import type { FloorInfo } from './floor'
import { useLimits } from './limits'
import { ShiftStrip, type StripSpan } from './ShiftStrip'
import { closeSlots, type TileView } from './tileView'
import { formatElapsed, statusOf, statusWord } from './timer'

export interface RunningInfo {
  member: Member
  /** Every running batch of this team member, so one tap stops all of them. */
  ids: string[]
  startedAt: number
  ms: number
}

const HOLD_MS = 500

/**
 * One team member: the name, the one thing that comes next, and their shift as a strip with the
 * break and meal on it. A running timer takes the tile: its clock, on dark glass that turns amber
 * and then red as it gets long.
 */
function Tile({
  member,
  running,
  info,
  view,
  nowMin,
  span,
  onOpen,
  onStop,
  onHold,
  onSelect,
  selected,
  shortNames,
}: {
  member: Member
  running: RunningInfo | undefined
  info: FloorInfo | undefined
  /** The shift, what comes next, and the marks for the strip. */
  view: TileView | undefined
  nowMin: number | null
  span: StripSpan | null
  /** Someone with no timer running: open what can be done for them. */
  onOpen: (anchor: HTMLButtonElement) => void
  /** On a bigger screen a tap picks the person, and the panel beside the grid does the rest. */
  onSelect?: () => void
  selected?: boolean
  /** Short names for the sash, by task or work center. */
  shortNames: Readonly<Record<string, string>>
  onStop: () => void
  onHold: () => void
}) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const held = useRef(false)
  const clear = () => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = null
  }
  const down = (_event: PointerEvent) => {
    if (!running) return
    held.current = false
    clear()
    timer.current = setTimeout(() => {
      held.current = true
      onHold()
    }, HOLD_MS)
  }
  const limits = useLimits()
  const status = running ? statusOf(running.ms, limits) : null
  const line = info?.line ?? null
  const next = view?.next ?? null
  // While a timer runs the clock leads; a break or meal that is close still gets its word under it.
  const close = running && view ? closeSlots(view.slots)[0] : undefined
  const sub = running
    ? [
        statusWord(status ?? 'ok', limits) || 'Timing',
        close ? `${close.kind === 'break' ? 'Break' : 'Meal'} ${close.time}` : '',
      ]
        .filter(Boolean)
        .join(' · ')
    : (next?.sub ?? '')
  const out = !running && view?.out ? view.out : null
  // Off batches for a task or another work center: a sash across the corner says what.
  const supporting = supportingNow(member.support ?? [])
  // The name says exactly what is on the tile, in the same order.
  const said = [
    member.name,
    supporting ? `Off batches: ${supporting}` : '',
    view ? view.range : '',
    running ? formatElapsed(running.ms) : (next?.text ?? ''),
    sub,
  ]
    .filter(Boolean)
    .join(' ')
  return (
    <button
      type="button"
      className="fx-tile"
      data-running={running ? 'true' : undefined}
      data-away={out ? 'true' : undefined}
      data-arriving={line?.kind === 'starts' ? 'true' : undefined}
      data-status={status ?? undefined}
      data-next={!running && next?.tone ? next.tone : undefined}
      data-selected={selected ? 'true' : undefined}
      data-compliance={info?.compliance ? 'true' : undefined}
      data-supporting={supporting ? 'true' : undefined}
      aria-pressed={onSelect ? Boolean(selected) : undefined}
      // The name starts with what is shown, so saying what you see (for voice control) works.
      aria-label={`${said}. ${running ? (onSelect ? 'Show details' : 'Stop timer') : onSelect ? 'Show details' : 'Choose an action'}`}
      onPointerDown={down}
      onPointerUp={clear}
      onPointerCancel={clear}
      onContextMenu={(e) => running && e.preventDefault()}
      onClick={(event) => {
        // A press-and-hold has already opened the sheet; the lift of the finger is not a tap.
        if (held.current) {
          held.current = false
          return
        }
        if (onSelect) onSelect()
        else if (running) onStop()
        else onOpen(event.currentTarget)
      }}
    >
      {supporting ? (
        <span className="fx-tile__sash" aria-hidden="true">
          {shortName(supporting, shortNames)}
        </span>
      ) : null}
      <span className="fx-tile__head" aria-hidden="true">
        <span className="fx-tile__name">{member.name}</span>{' '}
        {view ? <span className="fx-tile__shift">{view.range}</span> : null}
      </span>{' '}
      {running ? (
        <span className="fx-tile__clock" aria-hidden="true">
          {formatElapsed(running.ms)}
        </span>
      ) : next?.text ? (
        <span className="fx-tile__next" aria-hidden="true">
          {next.text}
        </span>
      ) : null}{' '}
      {sub ? (
        <span
          className="fx-tile__sub"
          data-struck={!running && next?.struck ? 'true' : undefined}
          aria-hidden="true"
        >
          {sub}
        </span>
      ) : null}
      {view ? (
        <ShiftStrip
          startMin={view.startMin}
          endMin={view.endMin}
          marks={view.marks}
          nowMin={nowMin}
          span={span}
        />
      ) : null}
    </button>
  )
}
const NO_SHORT_NAMES: Readonly<Record<string, string>> = {}
export interface GridViewProps {
  /** Short names for the sash on a tile off batches, by task or work center. */
  shortNames?: Readonly<Record<string, string>>
  /** Going home within the hour, or past it and still timing. Shown first. */
  leaving: readonly Member[]
  /** People from other work centers who are here now, in a group under the tiles. */
  helping: readonly Member[]
  /** Everyone else on the floor, in a fixed order so a tile stays where the thumb expects it. */
  onFloor: readonly Member[]
  /** Coming in within the hour, shown last and quieter. */
  arriving: readonly Member[]
  /** The rest of the team, one tap away. */
  others: readonly Member[]
  running: ReadonlyMap<string, RunningInfo>
  /** What each tile says besides the name, by shift. */
  info: ReadonlyMap<string, FloorInfo>
  /** The shift and the break and meal pills each tile shows, by shift. */
  views: ReadonlyMap<string, TileView>
  /** Minutes into the day for the tick on each strip, or null on another day. */
  nowMin: number | null
  /** The stretch of the day every strip shares. */
  span: StripSpan | null
  showOthers: boolean
  onToggleOthers: () => void
  /** Whether to show the line that explains the taps. It goes away once they are known. */
  showHint: boolean
  /** Given on a bigger screen: a tap picks a person instead of opening a menu or stopping a timer. */
  select?: { selectedId: string | null; onSelect: (member: Member) => void }
  /** Tapped a name with no timer running; `anchor` is the tile, for the menu to open beside. */
  onOpen: (member: Member, anchor: HTMLButtonElement) => void
  onStop: (info: RunningInfo) => void
  onEarlier: (info: RunningInfo) => void
  onLater: (info: RunningInfo) => void
  onDiscard: (info: RunningInfo) => void
}

/** Everyone at once: tap a name to choose what to do, tap a running timer to stop it. */
export function GridView(props: GridViewProps) {
  const [adjusting, setAdjusting] = useState<string | null>(null)
  const info = adjusting ? props.running.get(adjusting) : undefined
  const grid = (members: readonly Member[]) => (
    <div className="fx-tiles">
      {members.map((m) => (
        <Tile
          key={m.id}
          member={m}
          running={props.running.get(m.id)}
          info={props.info.get(m.id)}
          view={props.views.get(m.id)}
          nowMin={props.nowMin}
          span={props.span}
          onOpen={(anchor) => props.onOpen(m, anchor)}
          onSelect={props.select ? () => props.select?.onSelect(m) : undefined}
          selected={props.select?.selectedId === m.id}
          shortNames={props.shortNames ?? NO_SHORT_NAMES}
          onStop={() => {
            const r = props.running.get(m.id)
            if (r) props.onStop(r)
          }}
          onHold={() => setAdjusting(m.id)}
        />
      ))}
    </div>
  )
  return (
    <section className="fx-batches__section" aria-label="Team">
      {props.leaving.length +
        props.onFloor.length +
        props.arriving.length +
        props.helping.length ===
      0 ? (
        <Text tone="graphite">No one on shift.</Text>
      ) : null}
      {props.leaving.length > 0 ? grid(props.leaving) : null}
      {props.leaving.length > 0 && props.onFloor.length + props.arriving.length > 0 ? (
        <p className="fx-tiles__divider">
          <Icon name="chevron-up" size="sm" />
          Going home within the hour
        </p>
      ) : null}
      {props.onFloor.length > 0 ? grid(props.onFloor) : null}
      {props.arriving.length > 0 ? (
        <>
          <p className="fx-tiles__divider">
            <Icon name="chevron-down" size="sm" />
            Coming in within the hour
          </p>
          {grid(props.arriving)}
        </>
      ) : null}
      {props.helping.length > 0 ? (
        <section className="fx-tiles__group" aria-label="Helping from other work centers">
          <Text as="h2" variant="caption" className="fx-tiles__group-title">
            Helping from other work centers
          </Text>
          {grid(props.helping)}
        </section>
      ) : null}
      {props.showHint && !props.select ? (
        <Text tone="graphite" variant="label">
          Hold a timer to adjust it.
        </Text>
      ) : null}
      {props.others.length > 0 ? (
        <div className="fx-batches__more">
          <Button variant="quiet" onClick={props.onToggleOthers}>
            {props.showOthers ? 'Hide the others' : `Show ${props.others.length} not on shift now`}
          </Button>
        </div>
      ) : null}
      {props.showOthers && props.others.length > 0 ? grid(props.others) : null}

      {info ? (
        <Sheet
          open
          title={info.member.name}
          onClose={() => setAdjusting(null)}
          footer={
            <Button
              variant="primary"
              onClick={() => {
                setAdjusting(null)
                props.onStop(info)
              }}
            >
              Stop timer
            </Button>
          }
        >
          <Stack gap="3">
            <Text data variant="title2">
              {formatElapsed(info.ms)}
            </Text>
            <Button onClick={() => props.onEarlier(info)}>Started a minute earlier</Button>
            <Button onClick={() => props.onLater(info)}>Started a minute later</Button>
            <Button
              variant="destructive"
              onClick={() => {
                setAdjusting(null)
                props.onDiscard(info)
              }}
            >
              Discard this timer
            </Button>
          </Stack>
        </Sheet>
      ) : null}
    </section>
  )
}
