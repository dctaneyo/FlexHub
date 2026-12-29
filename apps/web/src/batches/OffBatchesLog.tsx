import { useState } from 'react'
import { Button } from '../design/Button'
import { Sheet } from '../design/Sheet'
import { Stack } from '../design/Stack'
import { Text } from '../design/Text'
import { TimeField } from '../design/TimeField'
import { formatTime } from '../design/time'
import type { Member } from '../team/roster'
import { editStint, midnightOf, type SupportStint, stintTimesProblem } from '../team/support'

const minuteOf = (base: number, ms: number) => Math.round((ms - base) / 60_000)

/**
 * Everyone's time off batches today, earliest first: who, for what, and from when to when. Each one
 * opens to change its times or delete it, which changes it everywhere it shows.
 */
export function OffBatchesLog(props: {
  members: readonly Member[]
  onChange: (member: Member, next: SupportStint[], message: string) => void
  onDelete: (member: Member, index: number) => void
}) {
  const [editing, setEditing] = useState<{ member: Member; index: number } | null>(null)
  const rows = props.members
    .flatMap((member) => (member.support ?? []).map((stint, index) => ({ member, stint, index })))
    .sort((a, b) => a.stint.from - b.stint.from)
  if (rows.length === 0) return null
  const clock = (ms: number) => formatTime(minuteOf(midnightOf(ms), ms))
  return (
    <section className="fx-batches__section fx-offlog" aria-labelledby="offlog-h">
      <Text as="h3" variant="caption" className="fx-panel__title" id="offlog-h">
        Off batches
      </Text>
      <ul className="fx-actlist">
        {rows.map(({ member, stint, index }) => (
          <li key={`${member.id}-${index}`}>
            <button
              type="button"
              className="fx-actlist__row fx-offlog__row"
              onClick={() => setEditing({ member, index })}
            >
              <strong>{member.name}</strong>
              <span>{stint.center}</span>
              <span className="fx-offlog__when">
                {stint.to === null
                  ? `since ${clock(stint.from)}`
                  : `${clock(stint.from)}–${clock(stint.to)}`}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {editing ? (
        <StintSheet
          member={editing.member}
          index={editing.index}
          onClose={() => setEditing(null)}
          onSave={(next) => {
            props.onChange(editing.member, next, `Changed ${editing.member.name}'s times`)
            setEditing(null)
          }}
          onDelete={() => {
            props.onDelete(editing.member, editing.index)
            setEditing(null)
          }}
        />
      ) : null}
    </section>
  )
}

/** One stretch off batches: its start and end, to change, or the whole thing to delete. */
function StintSheet(props: {
  member: Member
  index: number
  onClose: () => void
  onSave: (next: SupportStint[]) => void
  onDelete: () => void
}) {
  const stints = props.member.support ?? []
  const stint = stints[props.index] as SupportStint
  // Times are counted from the midnight before it started, so a night shift past 12a still works.
  const base = midnightOf(stint.from)
  const [from, setFrom] = useState(minuteOf(base, stint.from))
  const [to, setTo] = useState<number | null>(stint.to === null ? null : minuteOf(base, stint.to))
  const last = props.index === stints.length - 1
  const times = { from: base + from * 60_000, to: to === null ? null : base + to * 60_000 }
  const changed = times.from !== stint.from || times.to !== stint.to
  const problem = changed ? stintTimesProblem(stints, props.index, times, Date.now()) : null
  return (
    <Sheet
      open
      title={`${props.member.name}, ${stint.center}`}
      onClose={props.onClose}
      footer={
        <>
          <Button variant="destructive" onClick={props.onDelete}>
            Delete
          </Button>
          <Button
            variant="primary"
            disabled={!changed || problem !== null}
            onClick={() => props.onSave(editStint(stints, props.index, times))}
          >
            Save
          </Button>
        </>
      }
    >
      <Stack gap="4">
        <TimeField label="Started" value={from} max={2 * 1440} onChange={setFrom} />
        <TimeField
          label="Ended"
          value={to}
          max={2 * 1440}
          defaultValue={from}
          hint={to === null ? 'Still on it.' : undefined}
          error={problem ?? undefined}
          onChange={setTo}
        />
        {last && to !== null && stint.to === null ? (
          <Button variant="quiet" className="fx-plain-button" onClick={() => setTo(null)}>
            Still on it
          </Button>
        ) : null}
      </Stack>
    </Sheet>
  )
}
