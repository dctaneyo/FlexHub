import { useId, useState } from 'react'
import { Button } from '../design/Button'
import { NumberStepper } from '../design/NumberStepper'
import { Sheet } from '../design/Sheet'
import { Stack } from '../design/Stack'
import { Text } from '../design/Text'
import { formatTime } from '../design/time'
import { useLimits } from './limits'
import { type Log, type LogEntry, type LogRow, minuteOfDay } from './log'
import { formatElapsed, statusWord } from './timer'

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 'es'}`

export interface BatchLogProps {
  log: Log
  onSetMinutes: (entry: LogEntry, minutes: number) => void
  onDelete: (entry: LogEntry, who: string) => void
}

/**
 * Every batch of the day, a row for each team member. Each batch is a small block with how long it
 * took, and when it began and ended. Long ones are tinted and say so in words.
 */
export function BatchLog({ log, onSetMinutes, onDelete }: BatchLogProps) {
  const limits = useLimits()
  const [editing, setEditing] = useState<{ entry: LogEntry; who: string } | null>(null)
  const [minutes, setMinutes] = useState(0)
  if (log.rows.length === 0) return null
  return (
    <section className="fx-batches__section fx-log" aria-labelledby="log-h">
      <Text as="h2" variant="title3" id="log-h">
        Batch log
      </Text>
      <Text tone="graphite" data>
        {log.finished === 0
          ? 'None finished yet'
          : `${plural(log.finished, 'batch')} finished, average ${formatElapsed(log.averageMs ?? 0)}${log.over > 0 ? `, ${log.over} over ${limits.overMin}` : ''}`}
      </Text>
      <ul className="fx-log__list">
        {log.rows.map((row) => (
          <Row
            key={row.member.id}
            row={row}
            onOpen={(entry) => {
              setMinutes(Math.max(1, Math.round(entry.ms / 60_000)))
              setEditing({ entry, who: row.member.name })
            }}
          />
        ))}
      </ul>

      {editing ? (
        <Sheet
          open
          title={`${editing.who}, batch ${editing.entry.number}`}
          onClose={() => setEditing(null)}
          footer={
            <>
              <Button
                variant="destructive"
                onClick={() => {
                  onDelete(editing.entry, editing.who)
                  setEditing(null)
                }}
              >
                Delete batch
              </Button>
              <Button
                variant="primary"
                onClick={() => {
                  onSetMinutes(editing.entry, minutes)
                  setEditing(null)
                }}
              >
                Save
              </Button>
            </>
          }
        >
          <Stack gap="4">
            <Text tone="graphite" data>
              Started {formatTime(minuteOfDay(editing.entry.startedAt))}. Change how long it took if
              Stop was forgotten.
            </Text>
            <NumberStepper
              label="Minutes"
              value={minutes}
              min={1}
              max={240}
              onChange={setMinutes}
            />
          </Stack>
        </Sheet>
      ) : null}
    </section>
  )
}

function Row({ row, onOpen }: { row: LogRow; onOpen: (entry: LogEntry) => void }) {
  const limits = useLimits()
  const { member, entries, finished, averageMs } = row
  const whoId = useId()
  return (
    <li className="fx-log__row">
      <div className="fx-log__who">
        <Text as="strong" variant="lead" id={whoId}>
          {member.name}
        </Text>
        <Text as="span" variant="label" tone="graphite" data>
          {finished === 0
            ? 'timing now'
            : `${finished} done, average ${formatElapsed(averageMs ?? 0)}`}
        </Text>
      </div>
      <ul className="fx-log__blocks">
        {entries.map((e) => (
          <li key={e.id}>
            <button
              type="button"
              className="fx-log__block"
              data-status={e.running ? 'running' : e.status}
              disabled={e.running}
              // The block is named by what it shows. Whose it is comes from the name above it.
              aria-describedby={whoId}
              onClick={() => onOpen(e)}
            >
              <span className="fx-log__length">{e.running ? 'timing' : formatElapsed(e.ms)}</span>{' '}
              <span className="fx-log__when">
                {formatTime(minuteOfDay(e.startedAt))}
                {e.stoppedAt !== null ? `-${formatTime(minuteOfDay(e.stoppedAt))}` : ''}
              </span>
              {!e.running && statusWord(e.status, limits) ? (
                <>
                  {' '}
                  <span className="fx-log__word">{statusWord(e.status, limits)}</span>
                </>
              ) : null}
            </button>
          </li>
        ))}
      </ul>
    </li>
  )
}
