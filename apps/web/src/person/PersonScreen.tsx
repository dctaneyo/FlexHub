import { splitName } from '@flexhub/shared'
import { useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import '../batches/batches.css'
import { formatElapsed, limitsFromMinutes, statusWord } from '../batches/timer'
import { Button } from '../design/Button'
import { formatLong } from '../design/date'
import { Icon } from '../design/Icon'
import { Rule } from '../design/Rule'
import { Tag } from '../design/Tag'
import { Text } from '../design/Text'
import { formatTime } from '../design/time'
import { Composer } from '../notes/Composer'
import { KIND_LABEL, readNotes } from '../notes/model'
import { shiftLength } from '../plan/data'
import { useSettings } from '../settings/useSettings'
import { EmptyState } from '../shell/EmptyState'
import { useRouter } from '../shell/router'
import { useRows } from '../sync/useRows'
import { useSelectedDay } from '../team/selectedDay'
import { profileFor } from './profile'
import './person.css'

/** Everything on record about one team member, across days: batches, notes and shifts. */
export function PersonScreen({ personId }: { personId: string }) {
  return <PersonProfile personId={personId} />
}
/**
 * The profile itself. On its own page it has a way back to Team; shown in a sheet over Team on a
 * tablet or desktop (`embedded`), the sheet has the way out.
 */
export function PersonProfile({
  personId,
  embedded = false,
}: {
  personId: string
  embedded?: boolean
}) {
  const { navigate } = useRouter()
  const { settings } = useSettings()
  const [today] = useSelectedDay()
  const people = useRows('people')
  const dayTms = useRows('dayTms')
  const days = useRows('days')
  const batchRows = useRows('batchEvents')
  const noteRows = useRows('notes')
  const [writing, setWriting] = useState(false)
  const noteField = useRef<HTMLTextAreaElement>(null)
  const limits = useMemo(
    () => limitsFromMinutes(settings.timer.watchMin, settings.timer.overMin),
    [settings.timer.watchMin, settings.timer.overMin],
  )
  const ready = people.ready && dayTms.ready && days.ready && batchRows.ready && noteRows.ready
  const profile = useMemo(
    () =>
      ready
        ? profileFor({
            personId,
            people: people.rows,
            dayTms: dayTms.rows,
            days: days.rows,
            batchRows: batchRows.rows,
            notes: readNotes(noteRows.rows, days.rows),
            limits,
          })
        : null,
    [ready, personId, people.rows, dayTms.rows, days.rows, batchRows.rows, noteRows.rows, limits],
  )

  const back = embedded ? null : (
    <Button variant="quiet" icon="chevron-left" onClick={() => navigate('/team')}>
      Team
    </Button>
  )
  if (!ready) return <div className="fx-person">{back}</div>
  if (!profile)
    return (
      <div className="fx-person">
        {back}
        <EmptyState
          icon="team"
          title="Not on record"
          message="Team member not found."
          action={embedded ? undefined : { label: 'Go to Team', onClick: () => navigate('/team') }}
        />
      </div>
    )

  const { person, batches, notes, shifts } = profile
  const first = person.preferredName || splitName(person.gridName).first || person.gridName
  const b = batches

  return (
    <div className="fx-person">
      {back}
      <header className="fx-person__head">
        {embedded ? null : (
          <Text as="h2" variant="title2">
            {first}
          </Text>
        )}
        <Text tone="graphite" data>
          {person.gridName}
          {person.employeeId ? `, ${person.employeeId}` : ''}
        </Text>
      </header>

      <section className="fx-person__section" aria-labelledby="pb-h">
        <Text as="h3" variant="title3" id="pb-h">
          Batches
        </Text>
        {b.count === 0 ? (
          <Text tone="graphite">No batches timed yet.</Text>
        ) : (
          <>
            <Text data>
              {b.count} {b.count === 1 ? 'batch' : 'batches'}, average{' '}
              {formatElapsed(b.averageMs ?? 0)}
              {b.over > 0 ? `, ${b.over} over ${limits.overMin}` : ''}
            </Text>
            <Text tone="graphite" variant="label" data>
              Fastest {formatElapsed(b.fastestMs ?? 0)}, slowest {formatElapsed(b.slowestMs ?? 0)}
            </Text>
            <ul className="fx-person__list">
              {b.days.map((d) => (
                <li key={d.date} className="fx-person__row">
                  <Text as="span">{formatLong(d.date)}</Text>
                  <Text as="span" tone="graphite" data>
                    {d.count} {d.count === 1 ? 'batch' : 'batches'}, average{' '}
                    {formatElapsed(d.averageMs)}
                    {d.over > 0 ? `, ${d.over} over ${limits.overMin}` : ''}
                  </Text>
                  <Rule />
                </li>
              ))}
            </ul>
            <Text as="h4" variant="label" tone="graphite">
              Latest
            </Text>
            <ul className="fx-log__blocks">
              {b.recent.map((r) => (
                <li key={r.id}>
                  <div className="fx-log__block" data-status={r.status}>
                    <span className="fx-log__length">{formatElapsed(r.ms)}</span>{' '}
                    <span className="fx-log__when">{formatLong(r.date)}</span>
                    {statusWord(r.status, limits) ? (
                      <>
                        {' '}
                        <span className="fx-log__word">{statusWord(r.status, limits)}</span>
                      </>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      <section className="fx-person__section" aria-labelledby="pn-h">
        <Text as="h3" variant="title3" id="pn-h">
          Notes
        </Text>
        {writing ? (
          <Composer
            date={today}
            candidates={[{ id: person.id, label: first, names: [first], last: '', tier: 0 }]}
            personId={person.id}
            fieldRef={noteField}
            onDone={() => setWriting(false)}
          />
        ) : (
          <div>
            <Button
              icon="plus"
              onClick={() => {
                // Both inside the tap, so the keyboard comes up.
                flushSync(() => setWriting(true))
                noteField.current?.focus()
              }}
            >
              Add a note about {first}
            </Button>
          </div>
        )}
        {notes.length === 0 ? (
          <Text tone="graphite">Nothing written about {first} yet.</Text>
        ) : (
          <ul className="fx-person__list">
            {notes.map((n) => (
              <li key={n.id} className="fx-person__note">
                <span className="fx-person__meta">
                  {n.kind ? <Tag>{KIND_LABEL[n.kind]}</Tag> : null}
                  {n.isTask ? (
                    <Tag tone={n.doneAt ? 'neutral' : 'watch'}>{n.doneAt ? 'Done' : 'Task'}</Tag>
                  ) : null}
                  {n.pinned ? (
                    <span className="fx-person__pin">
                      <Icon name="pin" size="sm" />
                      <span className="fx-visually-hidden">Pinned</span>
                    </span>
                  ) : null}
                  {n.date ? (
                    <Text as="span" variant="label" tone="graphite">
                      {formatLong(n.date)}
                    </Text>
                  ) : null}
                </span>
                <Text as="span" className="fx-person__text">
                  {n.body}
                </Text>
                <Rule />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="fx-person__section" aria-labelledby="ps-h">
        <Text as="h3" variant="title3" id="ps-h">
          Shifts
        </Text>
        {shifts.length === 0 ? (
          <Text tone="graphite">Not on any day yet.</Text>
        ) : (
          <ul className="fx-person__list">
            {shifts.slice(0, 30).map((s) => (
              <li key={s.id} className="fx-person__row">
                <Text as="span">{formatLong(s.date)}</Text>
                <span className="fx-person__meta">
                  <Text as="span" tone="graphite" data>
                    {formatTime(s.startMin)} to {formatTime(s.endMin)} (
                    {shiftLength(s.startMin, s.endMin)} hrs)
                  </Text>
                  {s.callOut ? <Tag tone="over">Called out</Tag> : null}
                  {s.isTl ? <Tag tone="accent">TL</Tag> : null}
                  {s.sfs ? <Tag tone="accent">SFS</Tag> : null}
                  {s.training ? <Tag tone="watch">Training</Tag> : null}
                  {s.arrivedMin !== null ? (
                    <Tag tone="watch">
                      {s.arrivedMin > s.startMin ? 'Late' : 'Early'} {formatTime(s.arrivedMin)}
                    </Tag>
                  ) : null}
                  {s.leftMin !== null ? <Tag tone="watch">Left {formatTime(s.leftMin)}</Tag> : null}
                </span>
                <Rule />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
