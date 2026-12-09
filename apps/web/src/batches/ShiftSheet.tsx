import type { Rules } from '@flexhub/shared'
import { useState } from 'react'
import { Button } from '../design/Button'
import { Sheet } from '../design/Sheet'
import { Stack } from '../design/Stack'
import { Text } from '../design/Text'
import { TimeField } from '../design/TimeField'
import type { EntryRow, SpikeRow } from '../schedule/model'
import { shiftPreview } from '../schedule/plan'
import { type Member, working } from '../team/roster'

/**
 * Changes when someone works today, and says what happens to their break and meal before it is
 * saved: an untaken one that no longer fits moves, one that still fits stays where it is.
 */
export function ShiftSheet(props: {
  member: Member
  members: readonly Member[]
  entries: readonly EntryRow[]
  spikes: readonly SpikeRow[]
  rules?: Rules
  date: string
  onSave: (startMin: number, endMin: number, moves: string[]) => void
  onClose: () => void
}) {
  const hours = working(props.member)
  const [startMin, setStartMin] = useState(hours.startMin)
  const [endMin, setEndMin] = useState(hours.endMin)
  const changed = startMin !== hours.startMin || endMin !== hours.endMin
  const moves = changed
    ? shiftPreview({
        date: props.date,
        member: { ...props.member, startMin, endMin, arrivedMin: null, leftMin: null },
        members: props.members,
        entries: props.entries,
        spikes: props.spikes,
        rules: props.rules,
        now: Date.now(),
      })
    : []
  return (
    <Sheet
      open
      title={`Shift for ${props.member.name}`}
      onClose={props.onClose}
      footer={
        <Button
          variant="primary"
          disabled={!changed}
          onClick={() => props.onSave(startMin, endMin, moves)}
        >
          Save
        </Button>
      }
    >
      <Stack gap="4">
        <TimeField
          label="Starts"
          value={startMin}
          onChange={(v) => {
            // Moving the start keeps the length of the shift, so the end never ends up before it.
            setStartMin(v)
            if (endMin <= v) setEndMin(v + (hours.endMin - hours.startMin))
          }}
        />
        <TimeField
          label="Ends"
          value={endMin}
          min={startMin + 15}
          max={startMin + 16 * 60}
          onChange={setEndMin}
        />
        {changed ? (
          <div role="status" className="fx-shiftnote">
            {moves.length === 0 ? (
              <Text tone="graphite">Their break and meal stay where they are.</Text>
            ) : (
              <>
                <Text tone="graphite">Their schedule changes to fit:</Text>
                <ul className="fx-shiftnote__list">
                  {moves.map((line) => (
                    <li key={line}>
                      <Text data>{line}</Text>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        ) : null}
      </Stack>
    </Sheet>
  )
}
