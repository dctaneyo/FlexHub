import { useState } from 'react'
import { Button } from '../design/Button'
import { Sheet } from '../design/Sheet'
import { Stack } from '../design/Stack'
import { Switch } from '../design/Switch'
import { Tag } from '../design/Tag'
import { Text } from '../design/Text'
import { TextField } from '../design/TextField'
import { formatRange } from '../design/time'
import { leafName } from '../team/centers'
import { type Member, working } from '../team/roster'
import { onDuty } from './timer'

const SHOWN = 40
/**
 * Brings someone from another work center onto the Floor, to be timed for batches while they help.
 * Those trained in Fulfillment come first, and "on shift now" keeps the list to who is here.
 */
export function HelperSheet(props: {
  people: readonly Member[]
  /** Minutes into the day when this is today; otherwise everyone is listed. */
  nowMin: number | null
  onPick: (member: Member) => void
  onClose: () => void
}) {
  const [query, setQuery] = useState('')
  const [hereNow, setHereNow] = useState(props.nowMin !== null)
  const [trainedOnly, setTrainedOnly] = useState(false)
  const q = query.trim().toLowerCase()
  const listed = props.people
    .filter((m) => !hereNow || props.nowMin === null || onDuty(working(m), props.nowMin))
    .filter((m) => !trainedOnly || m.trained)
    .filter(
      (m) =>
        q === '' ||
        [m.name, m.gridName, m.preferredName, leafName(m.workCenter)].some((t) =>
          t.toLowerCase().includes(q),
        ),
    )
    .sort(
      (a, b) =>
        Number(b.trained === true) - Number(a.trained === true) || a.name.localeCompare(b.name),
    )
  return (
    <Sheet open title="Bring someone to the Floor" onClose={props.onClose}>
      <Stack gap="4">
        <Text tone="graphite">
          Time a helper&apos;s batches. Their breaks stay with their own team.
        </Text>
        <TextField
          label="Search"
          type="search"
          value={query}
          onChange={setQuery}
          placeholder="Name or work center"
          autoComplete="off"
        />
        {props.nowMin !== null ? (
          <Switch label="On shift now" checked={hereNow} onChange={setHereNow} />
        ) : null}
        <Switch label="Fulfillment trained only" checked={trainedOnly} onChange={setTrainedOnly} />
        {listed.length === 0 ? (
          <Text tone="graphite">
            {trainedOnly && props.people.every((m) => !m.trained)
              ? 'No one is Fulfillment trained yet.'
              : 'Nobody matches.'}
          </Text>
        ) : (
          <ul className="fx-helpers">
            {listed.slice(0, SHOWN).map((m) => (
              <li key={m.id}>
                <Button className="fx-helpers__pick" onClick={() => props.onPick(m)}>
                  <span className="fx-helpers__who">
                    <strong>{m.name}</strong>
                    <span className="fx-helpers__line">
                      {leafName(m.workCenter)} ·{' '}
                      {formatRange(working(m).startMin, working(m).endMin)}
                    </span>
                  </span>
                  {m.trained ? <Tag tone="accent">Fulfillment trained</Tag> : null}
                </Button>
              </li>
            ))}
          </ul>
        )}
        {listed.length > SHOWN ? (
          <Text tone="graphite" variant="label">
            {SHOWN} of {listed.length}. Search for more.
          </Text>
        ) : null}
      </Stack>
    </Sheet>
  )
}
