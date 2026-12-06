import { useState } from 'react'
import { Button } from '../design/Button'
import { NumberStepper } from '../design/NumberStepper'
import { Sheet } from '../design/Sheet'
import { Stack } from '../design/Stack'
import { Text } from '../design/Text'
import { TimeField } from '../design/TimeField'
import type { SpikeRow } from './model'

/** A stretch of extra demand: when it starts, and how many more team members are needed. */
export function SpikeSheet(props: {
  spike: SpikeRow | null
  onSave: (startMin: number, delta: number) => void
  onRemove: () => void
  onClose: () => void
}) {
  const [startMin, setStartMin] = useState<number | null>(props.spike?.startMin ?? null)
  const [delta, setDelta] = useState(props.spike?.delta ?? 5)
  const [error, setError] = useState('')
  return (
    <Sheet
      open
      title={props.spike ? 'Edit spike' : 'Add spike'}
      onClose={props.onClose}
      footer={
        <>
          {props.spike ? (
            <Button variant="destructive" onClick={props.onRemove}>
              Remove spike
            </Button>
          ) : null}
          <Button
            variant="primary"
            onClick={() =>
              startMin === null ? setError('Choose when it starts.') : props.onSave(startMin, delta)
            }
          >
            Save spike
          </Button>
        </>
      }
    >
      <Stack gap="4">
        <Text tone="graphite">
          It lasts an hour, or until the next spike starts. Breaks and meals are kept out of it when
          they can be.
        </Text>
        <TimeField
          label="Starts"
          value={startMin}
          defaultValue={10 * 60}
          min={0}
          max={24 * 60}
          onChange={(v) => {
            setStartMin(v)
            setError('')
          }}
          error={error}
        />
        <NumberStepper
          label="More team members needed"
          value={delta}
          min={1}
          max={200}
          onChange={setDelta}
        />
      </Stack>
    </Sheet>
  )
}
