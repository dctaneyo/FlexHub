import { mergeSplits, parseGridPaste } from '@flexhub/shared'
import { useMemo, useState } from 'react'
import { Button } from '../../design/Button'
import { formatLong } from '../../design/date'
import { Sheet } from '../../design/Sheet'
import { Stack } from '../../design/Stack'
import { Text } from '../../design/Text'
import { TextArea } from '../../design/TextArea'
import { formatTime } from '../../design/time'
import { type ImportRecord, readImports } from './history'

const clock = (at: number) => {
  const d = new Date(at)
  return formatTime(d.getHours() * 60 + d.getMinutes())
}
const dayOf = (at: number) =>
  new Date(at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
/** One import: the text as pasted, and how it was read. */
function Detail({ record }: { record: ImportRecord }) {
  const result = useMemo(() => {
    const read = parseGridPaste(record.text)
    return { ...read, people: mergeSplits(read.rows) }
  }, [record])
  const byCenter = useMemo(() => {
    const groups = new Map<string, string[]>()
    for (const r of result.people)
      groups.set(r.center, [...(groups.get(r.center) ?? []), r.gridName])
    return [...groups.entries()]
  }, [result])
  return (
    <Stack gap="4">
      <Text tone="graphite">
        Added to {formatLong(record.date)} on {dayOf(record.at)} at {clock(record.at)}:{' '}
        {record.people} {record.people === 1 ? 'person' : 'people'}.
      </Text>
      <section aria-label="How it was read" className="fx-history__read">
        <Text as="h3" variant="title3">
          How it was read
        </Text>
        <Text tone="graphite" variant="label">
          {result.people.length} team members in {byCenter.length} work centers. Read again now, the
          same way as when it was pasted.
        </Text>
        {result.notes.length === 0 ? (
          <Text variant="label">Every department&apos;s count matched what the grid said.</Text>
        ) : (
          result.notes.map((n) => (
            <Text key={n} variant="label" role="note">
              {n}
            </Text>
          ))
        )}
        <ul className="fx-history__counts">
          {result.counts.map((c) => (
            <li key={c.department}>
              <Text as="span" variant="label" data>
                {c.department}: the grid says {c.expected}, {c.read} read
              </Text>
            </li>
          ))}
        </ul>
        <ul className="fx-history__centers">
          {byCenter.map(([center, names]) => (
            <li key={center}>
              <Text as="strong" variant="label">
                {center} ({names.length})
              </Text>
              <Text tone="graphite" variant="label">
                {names.join('; ')}
              </Text>
            </li>
          ))}
        </ul>
      </section>
      <TextArea
        label="What was pasted"
        value={record.text}
        onChange={() => {}}
        rows={10}
        readOnly
      />
    </Stack>
  )
}
/** The last few pastes, kept on this device, to look back on what was pasted and how it was read. */
export function ImportHistory(props: { onClose: () => void }) {
  const records = useMemo(readImports, [])
  const [open, setOpen] = useState<ImportRecord | null>(null)
  return (
    <Sheet
      open
      title={open ? `Pasted ${dayOf(open.at)}, ${clock(open.at)}` : 'Import history'}
      onClose={props.onClose}
    >
      {open ? (
        <Stack gap="4">
          <Button variant="quiet" onClick={() => setOpen(null)}>
            Back to the list
          </Button>
          <Detail record={open} />
        </Stack>
      ) : records.length === 0 ? (
        <Text tone="graphite">
          Nothing has been imported on this device yet. The last few pastes are kept here.
        </Text>
      ) : (
        <Stack gap="2">
          <Text tone="graphite">
            The last pastes added on this device, newest first. Open one to see the text and how it
            was read.
          </Text>
          {records.map((r) => (
            <Button key={r.id} onClick={() => setOpen(r)}>
              {formatLong(r.date)} · {r.people} added · pasted {dayOf(r.at)}, {clock(r.at)}
            </Button>
          ))}
        </Stack>
      )}
    </Sheet>
  )
}
