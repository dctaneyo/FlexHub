import { useState } from 'react'
import { Button } from '../design/Button'
import { ChoiceGrid } from '../design/ChoiceGrid'
import { Sheet } from '../design/Sheet'
import { Stack } from '../design/Stack'
import { Text } from '../design/Text'
import { TextField } from '../design/TextField'
import { formatHourShort, formatTime } from '../design/time'
import type { SpikeRow } from './model'

/** The counts people ask for most often. Anything else goes through "Other". */
const COUNTS = ['5', '10', '15', '20', '25', '30'] as const
const MINUTES = ['0', '15', '30', '45'] as const
/** Hours in the order a day runs for a fulfillment shift: 5a through the night to 4a. */
const HOURS = Array.from({ length: 24 }, (_, i) => (i + 5) % 24)

/**
 * A stretch of extra demand: when it starts, and how many more team members are needed. Each answer
 * is one tap: the hour, the minutes (on the hour unless said otherwise), and the count.
 */
export function SpikeSheet(props: {
  spike: SpikeRow | null
  onSave: (startMin: number, delta: number) => void
  onRemove: () => void
  onClose: () => void
}) {
  const [hour, setHour] = useState<string | null>(
    props.spike ? String(Math.floor(props.spike.startMin / 60) % 24) : null,
  )
  const [minute, setMinute] = useState<string>(
    props.spike ? String(props.spike.startMin % 60) : '0',
  )
  const startingCount = props.spike ? String(props.spike.delta) : null
  const [count, setCount] = useState<string | null>(
    startingCount === null
      ? null
      : (COUNTS as readonly string[]).includes(startingCount)
        ? startingCount
        : 'other',
  )
  // Typed, so any number is one entry away: 12, 35, 47.
  const [other, setOther] = useState(
    props.spike && !(COUNTS as readonly string[]).includes(String(props.spike.delta))
      ? String(props.spike.delta)
      : '',
  )
  const [error, setError] = useState('')

  const typed = /^\d{1,3}$/.test(other.trim()) ? Number(other) : null
  const delta = count === 'other' ? typed : count === null ? null : Number(count)
  const startMin = hour === null ? null : Number(hour) * 60 + Number(minute)
  const save = () => {
    if (startMin === null) return setError('Choose the hour it starts.')
    if (delta === null)
      return setError(
        count === 'other' ? 'Type how many more are needed.' : 'Choose how many more are needed.',
      )
    if (delta < 1) return setError('It needs at least 1 more person.')
    props.onSave(startMin, delta)
  }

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
          <Button variant="primary" onClick={save}>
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
        <Stack gap="2">
          <Text as="h3" variant="label">
            Starts
          </Text>
          <ChoiceGrid
            label="Start hour"
            options={HOURS.map((h) => ({ value: String(h), label: formatHourShort(h * 60) }))}
            value={hour}
            onChange={(v) => {
              setHour(v)
              setError('')
            }}
            columns={6}
          />
          <ChoiceGrid
            label="Minutes"
            options={MINUTES.map((m) => ({ value: m, label: `:${m.padStart(2, '0')}` }))}
            value={minute}
            onChange={setMinute}
          />
        </Stack>
        <Stack gap="2">
          <Text as="h3" variant="label">
            More team members needed
          </Text>
          <ChoiceGrid
            label="More team members needed"
            options={[
              ...COUNTS.map((c) => ({ value: c, label: c })),
              { value: 'other', label: 'Other' },
            ]}
            value={count}
            onChange={(v) => {
              setCount(v)
              setError('')
            }}
            columns={4}
          />
          {count === 'other' ? (
            <TextField
              label="Number needed"
              value={other}
              inputMode="numeric"
              pattern="[0-9]*"
              autoComplete="off"
              maxLength={3}
              onChange={(v) => {
                setOther(v)
                setError('')
              }}
            />
          ) : null}
        </Stack>
        {startMin !== null && delta !== null ? (
          <Text data>
            {formatTime(startMin)}, {delta} more needed
          </Text>
        ) : null}
        {error ? (
          <Text role="alert" className="fx-schedule__warning">
            {error}
          </Text>
        ) : null}
      </Stack>
    </Sheet>
  )
}
