import { checkEntry, type Rules, type Spike } from '@flexhub/shared'
import { useState } from 'react'
import { Button } from '../design/Button'
import { Sheet } from '../design/Sheet'
import { Stack } from '../design/Stack'
import { Switch } from '../design/Switch'
import { Text } from '../design/Text'
import { TimeField } from '../design/TimeField'
import { formatTime } from '../design/time'
import { type Member, working } from '../team/roster'
import type { EntryRow } from './model'

export interface EntryTarget {
  /** The row being edited, or undefined when adding a missing break or meal. */
  entry?: EntryRow
  member: Member
  kind: 'break' | 'meal'
  startMin: number
}

/** Moves a break or meal. Anything the rules would object to is said, never blocked. */
export function EntrySheet(props: {
  target: EntryTarget
  spikes: readonly Spike[]
  siblings: readonly EntryRow[]
  rules?: Rules
  /** `taken` is whether it should now count as started. */
  onSave: (startMin: number, locked: boolean, taken: boolean) => void
  onRemove: () => void
  onClose: () => void
}) {
  const { member, kind, entry } = props.target
  const [startMin, setStartMin] = useState(props.target.startMin)
  const [locked, setLocked] = useState(entry?.locked ?? true)
  const [taken, setTaken] = useState(entry?.takenAt != null)
  const length = kind === 'break' ? 15 : 30
  const others = props.siblings.filter((s) => s.kind !== kind)
  const warnings = checkEntry(
    { kind, startMin, lengthMin: length },
    working(member),
    props.spikes,
    others,
    props.rules,
  )
  const label = kind === 'break' ? 'Break' : 'Meal'
  return (
    <Sheet
      open
      title={`${label} for ${member.name}`}
      onClose={props.onClose}
      footer={
        <>
          {entry ? (
            <Button variant="destructive" onClick={props.onRemove}>
              Remove {label.toLowerCase()}
            </Button>
          ) : null}
          <Button
            variant="primary"
            onClick={() =>
              props.onSave(startMin, locked || startMin !== props.target.startMin, taken)
            }
          >
            Save
          </Button>
        </>
      }
    >
      <Stack gap="4">
        <Text tone="graphite" data>
          Shift {formatTime(member.startMin)} to {formatTime(member.endMin)}
          {entry?.reason ? `. ${entry.reason}` : ''}
        </Text>
        <TimeField
          label="Starts"
          value={startMin}
          min={working(member).startMin}
          max={working(member).endMin - 15}
          onChange={setStartMin}
        />
        <Text data>
          {formatTime(startMin)} to {formatTime(startMin + length)}
        </Text>
        {warnings.length > 0 ? (
          <Stack gap="2" role="note" aria-label="Heads up">
            {warnings.map((w) => (
              <Text key={w} className="fx-schedule__warning">
                Heads up: {w}
              </Text>
            ))}
          </Stack>
        ) : null}
        {entry ? <Switch label="Taken" checked={taken} onChange={setTaken} /> : null}
        <Switch label="Keep here when rebuilding" checked={locked} onChange={setLocked} />
      </Stack>
    </Sheet>
  )
}
