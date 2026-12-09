import type { Rules } from '@flexhub/shared'
import { useState } from 'react'
import { Button } from '../design/Button'
import { Picker } from '../design/Picker'
import { Sheet } from '../design/Sheet'
import { Stack } from '../design/Stack'
import { Text } from '../design/Text'
import { TimeField } from '../design/TimeField'
import type { EntryRow, SpikeRow } from '../schedule/model'
import { shiftPreview } from '../schedule/plan'
import { useSettings } from '../settings/useSettings'
import { type Center, centerName, centerOptions, toStored } from './centers'
import { type Member, validateHours } from './roster'

export interface ShiftChange {
  startMin: number
  endMin: number
  arrivedMin: number | null
  leftMin: number | null
  workCenter: Center
}
/**
 * When and where someone works today: the grid hours, the hours actually worked, and the work
 * center. It says what happens to their break and meal before it is saved: an untaken one that no
 * longer fits moves, one that still fits stays where it is.
 */
export function ShiftSheet(props: {
  member: Member
  members: readonly Member[]
  entries: readonly EntryRow[]
  spikes: readonly SpikeRow[]
  rules?: Rules
  date: string
  onSave: (change: ShiftChange, moves: string[]) => void
  onClose: () => void
}) {
  const { member } = props
  const { settings } = useSettings()
  const [startMin, setStartMin] = useState(member.startMin)
  const [endMin, setEndMin] = useState(member.endMin)
  const [arrivedMin, setArrivedMin] = useState(member.arrivedMin)
  const [leftMin, setLeftMin] = useState(member.leftMin)
  const [workCenter, setWorkCenter] = useState<Center>(toStored(member.workCenter))
  const changed =
    startMin !== member.startMin ||
    endMin !== member.endMin ||
    arrivedMin !== member.arrivedMin ||
    leftMin !== member.leftMin ||
    workCenter !== toStored(member.workCenter)
  const errors = validateHours({ startMin, endMin, arrivedMin, leftMin })
  const valid = Object.keys(errors).length === 0
  const moves =
    changed && valid
      ? shiftPreview({
          date: props.date,
          member: { ...member, startMin, endMin, arrivedMin, leftMin, workCenter },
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
      title={`Shift for ${member.name}`}
      onClose={props.onClose}
      footer={
        <Button
          variant="primary"
          disabled={!changed || !valid}
          onClick={() => props.onSave({ startMin, endMin, arrivedMin, leftMin, workCenter }, moves)}
        >
          Save
        </Button>
      }
    >
      <Stack gap="4">
        <Picker
          label="Works in today"
          options={centerOptions(settings.centers, [workCenter])}
          value={centerName(workCenter)}
          onChange={(v) => setWorkCenter(toStored(v))}
          hint="Only Fulfillment gets a break and meal schedule here."
        />
        <TimeField
          label="Starts"
          value={startMin}
          onChange={(v) => {
            // Moving the start keeps the length of the shift, so the end never ends up before it.
            setStartMin(v)
            if (endMin <= v) setEndMin(v + (member.endMin - member.startMin))
          }}
        />
        <TimeField
          label="Ends"
          value={endMin}
          min={startMin + 15}
          max={startMin + 16 * 60}
          onChange={setEndMin}
        />
        <Stack gap="3" role="group" aria-label="Today's actual hours">
          <Text as="h3" variant="label">
            Today, if different from the grid
          </Text>
          <TimeField
            label="Arrived at"
            value={arrivedMin}
            defaultValue={startMin}
            onChange={setArrivedMin}
            error={errors.arrivedMin}
            hint="Late or early. The schedule works from when they arrived."
          />
          <TimeField
            label="Leaves at"
            value={leftMin}
            defaultValue={endMin}
            onChange={setLeftMin}
            error={errors.leftMin}
            hint="Leaving early. Their break and meal are planned to fit."
          />
          {arrivedMin !== null || leftMin !== null ? (
            <Button
              variant="quiet"
              onClick={() => {
                setArrivedMin(null)
                setLeftMin(null)
              }}
            >
              Back to the grid hours
            </Button>
          ) : null}
        </Stack>
        {changed && valid ? (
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
