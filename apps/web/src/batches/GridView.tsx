import { Fragment, type PointerEvent, useRef, useState } from 'react'
import { Button } from '../design/Button'
import { Icon } from '../design/Icon'
import { Pill } from '../design/Pill'
import { Sheet } from '../design/Sheet'
import { Stack } from '../design/Stack'
import { Text } from '../design/Text'
import type { Member } from '../team/roster'
import type { FloorInfo } from './floor'
import { useLimits } from './limits'
import { closeSlots, type Slot, type TileView } from './tileView'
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
 * One team member: the name, and what matters about them. A running timer shows its clock, tinted
 * amber and then red as it gets long. Otherwise a single line says what is coming, or nothing.
 */
function Tile({
  member,
  running,
  info,
  view,
  onOpen,
  onStop,
  onHold,
  onSelect,
  selected,
}: {
  member: Member
  running: RunningInfo | undefined
  info: FloorInfo | undefined
  /** The shift, the break and meal pills, and whether they are out. */
  view: TileView | undefined
  /** Someone with no timer running: open what can be done for them. */
  onOpen: (anchor: HTMLButtonElement) => void
  /** On a bigger screen a tap picks the person, and the panel beside the grid does the rest. */
  onSelect?: () => void
  selected?: boolean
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
  // Only a timer tints a tile. A break or meal that is close shows on its own pill, so the two never
  // look alike.
  const tint = status
  const sayStatus = status ? statusWord(status, limits) : ''
  // While a timer runs only what is close is shown; otherwise the whole day.
  const slots: readonly Slot[] = view ? (running ? closeSlots(view.slots) : view.slots) : []
  const out = !running && view?.out ? view.out : null
  const compliance = info?.compliance ? line : null
  // The name says exactly what is on the tile, in the same order, then adds what the colors mean.
  const word = (x: Slot) =>
    `${x.state === 'add' ? '+ ' : ''}${x.kind === 'break' ? 'Break' : 'Meal'}`
  const shown = [
    member.name,
    view ? `(${view.range})` : '',
    running ? formatElapsed(running.ms) : '',
    compliance
      ? `${compliance.label} ${compliance.time}`
      : view?.note
        ? view.note
        : slots
            .map(
              (x) =>
                `${word(x)}${x.time ? ` ${x.time}` : ''}${x.state === 'missed' ? ' missed' : ''}`,
            )
            .join(' '),
    !compliance && !running ? (view?.ghost ?? '') : '',
    out ? `${out.kind === 'break' ? 'Break' : 'Meal'} Due back ${out.time}` : '',
  ]
    .filter(Boolean)
    .join(' ')
  const also = [
    ...slots
      .filter((x) => SAID[x.state])
      .map((x) => `${x.kind === 'break' ? 'Break' : 'Meal'}${SAID[x.state]}`),
    sayStatus,
  ].filter(Boolean)
  const said = [shown, ...also].join('. ')
  return (
    <button
      type="button"
      className="fx-tile"
      data-running={running ? 'true' : undefined}
      data-away={out ? 'true' : undefined}
      data-arriving={line?.kind === 'starts' ? 'true' : undefined}
      data-status={tint ?? undefined}
      // A meal that is close or past pulses, from 15 minutes out: meals must not be missed. It rides
      // on the tile whether or not a timer is running.
      data-pulse={info?.mealAlert === 'urgent' ? 'true' : undefined}
      data-selected={selected ? 'true' : undefined}
      data-compliance={info?.compliance ? 'true' : undefined}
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
      <span className="fx-tile__head" aria-hidden="true">
        <span className="fx-tile__name">{member.name}</span>{' '}
        {view ? <span className="fx-tile__shift">({view.range})</span> : null}
      </span>{' '}
      {running ? (
        <span className="fx-tile__clock" aria-hidden="true">
          {formatElapsed(running.ms)}
        </span>
      ) : null}
      {compliance ? (
        <span className="fx-tile__alert" aria-hidden="true">
          <span className="fx-tile__what">{compliance.label}</span>{' '}
          <span className="fx-tile__when">{compliance.time}</span>
        </span>
      ) : (
        <>
          {view?.note ? (
            <span className="fx-tile__ghost" aria-hidden="true">
              {view.note}
            </span>
          ) : (
            slots.map((x) => (
              <Fragment key={x.kind}>
                <span className="fx-tile__slot" aria-hidden="true">
                  <Pill kind={x.kind} state={x.state}>
                    {x.state === 'add' ? '+ ' : ''}
                    {x.kind === 'break' ? 'Break' : 'Meal'}
                  </Pill>{' '}
                  {x.time ? <span className="fx-tile__when">{x.time}</span> : null}{' '}
                  {x.state === 'taken' ? <Icon name="check" size="sm" /> : null}
                  {x.state === 'skipped' ? <Icon name="close" size="sm" /> : null}
                  {x.state === 'missed' ? <span className="fx-tile__ghost">missed</span> : null}
                </span>{' '}
              </Fragment>
            ))
          )}
          {!running && view?.ghost ? (
            <>
              {' '}
              <span className="fx-tile__ghost" aria-hidden="true">
                {view.ghost}
              </span>
            </>
          ) : null}
        </>
      )}
      {out ? ' ' : null}
      {out ? (
        <span className="fx-tile__sash" data-kind={out.kind} aria-hidden="true">
          <Pill kind={out.kind} state="coming">
            {out.kind === 'break' ? 'Break' : 'Meal'}
          </Pill>{' '}
          Due back {out.time}
        </span>
      ) : null}
    </button>
  )
}
const SAID: Record<Slot['state'], string> = {
  coming: '',
  soon: ', close',
  taken: ', taken',
  skipped: ', skipped',
  missed: ', missed',
  add: '',
}
export interface GridViewProps {
  /** Going home within the hour, or past it and still timing. Shown first. */
  leaving: readonly Member[]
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
          onOpen={(anchor) => props.onOpen(m, anchor)}
          onSelect={props.select ? () => props.select?.onSelect(m) : undefined}
          selected={props.select?.selectedId === m.id}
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
      {props.leaving.length + props.onFloor.length + props.arriving.length === 0 ? (
        <Text tone="graphite">Nobody is on shift right now.</Text>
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
      {props.showHint && !props.select ? (
        <Text tone="graphite" variant="label">
          Tap a name for actions. Hold a running timer to change it.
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
