import { type PointerEvent, useRef, useState } from 'react'
import { Button } from '../design/Button'
import { Sheet } from '../design/Sheet'
import { Stack } from '../design/Stack'
import { Text } from '../design/Text'
import type { Member } from '../team/roster'
import { useLimits } from './limits'
import { formatElapsed, statusOf, statusWord } from './timer'

export interface RunningInfo {
  member: Member
  /** Every running batch of this team member, so one tap stops all of them. */
  ids: string[]
  startedAt: number
  ms: number
}

const HOLD_MS = 500

/** One team member. A name alone until a timer runs; then the clock, tinted as it gets long. */
function Tile({
  member,
  running,
  away,
  onStart,
  onStop,
  onHold,
}: {
  member: Member
  running: RunningInfo | undefined
  /** What they are away on right now, if anything: shown so nobody times a batch for them. */
  away?: 'break' | 'meal'
  onStart: () => void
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
  return (
    <button
      type="button"
      className="fx-tile"
      data-running={running ? 'true' : undefined}
      data-away={!running && away ? away : undefined}
      data-status={status ?? undefined}
      // The name starts with what is shown, so saying what you see (for voice control) works.
      aria-label={
        running
          ? `${member.name} ${formatElapsed(running.ms)} ${status ? statusWord(status, limits) : ''}. Stop timer`.replace(
              /\s+\./,
              '.',
            )
          : away
            ? `${member.name} On ${away}. Start timer`
            : `${member.name}. Start timer`
      }
      onPointerDown={down}
      onPointerUp={clear}
      onPointerCancel={clear}
      onContextMenu={(e) => running && e.preventDefault()}
      onClick={() => {
        // A press-and-hold has already opened the sheet; the lift of the finger is not a tap.
        if (held.current) {
          held.current = false
          return
        }
        if (running) onStop()
        else onStart()
      }}
    >
      <span className="fx-tile__name">{member.name}</span>
      {!running && away ? (
        <>
          {' '}
          <span className="fx-tile__word">On {away}</span>
        </>
      ) : null}
      {running ? (
        <>
          {' '}
          <span className="fx-tile__clock" aria-hidden="true">
            {formatElapsed(running.ms)}
          </span>{' '}
          <span className="fx-tile__word" aria-hidden="true">
            {status ? statusWord(status, limits) : ''}
          </span>
        </>
      ) : null}
    </button>
  )
}

export interface GridViewProps {
  /** Who is shown, in a fixed order so a tile stays where the thumb expects it. */
  tiles: readonly Member[]
  /** The rest of the team, one tap away. */
  others: readonly Member[]
  running: ReadonlyMap<string, RunningInfo>
  /** Who is on a break or meal now, by shift. */
  away: ReadonlyMap<string, 'break' | 'meal'>
  showOthers: boolean
  onToggleOthers: () => void
  onAdd: () => void
  onStart: (member: Member) => void
  onStop: (info: RunningInfo) => void
  onEarlier: (info: RunningInfo) => void
  onLater: (info: RunningInfo) => void
  onDiscard: (info: RunningInfo) => void
}

/** Everyone at once: tap a name to start their timer, tap again to stop it. */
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
          away={props.away.get(m.id)}
          onStart={() => props.onStart(m)}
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
    <section className="fx-batches__section" aria-labelledby="grid-h">
      <Text as="h2" variant="title3" id="grid-h">
        {props.running.size === 0 ? 'Nobody is timing a batch' : `${props.running.size} timing`}
      </Text>
      {props.tiles.length === 0 ? (
        <Text tone="graphite">Nobody is on shift right now.</Text>
      ) : (
        grid(props.tiles)
      )}
      <Text tone="graphite" variant="label">
        Tap a name to start or stop. Press and hold a running timer to change it.
      </Text>
      <div className="fx-batches__more">
        <Button icon="plus" onClick={props.onAdd}>
          Add team member
        </Button>
        {props.others.length > 0 ? (
          <Button variant="quiet" onClick={props.onToggleOthers}>
            {props.showOthers ? 'Hide the others' : `Show ${props.others.length} not on shift now`}
          </Button>
        ) : null}
      </div>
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
