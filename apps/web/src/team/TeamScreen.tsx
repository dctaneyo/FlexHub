import { useEffect, useMemo, useState } from 'react'
import { Button } from '../design/Button'
import { DateField } from '../design/DateField'
import { addDays, formatLong, todayIso } from '../design/date'
import { IconButton } from '../design/IconButton'
import { Rule } from '../design/Rule'
import { Tag } from '../design/Tag'
import { Text } from '../design/Text'
import { useToast } from '../design/Toast'
import { formatTime } from '../design/time'
import { EmptyState } from '../shell/EmptyState'
import { useRows } from '../sync/useRows'
import { applyImport, dayIdFor, removeMember, restoreMember, saveMember } from './actions'
import { DayBar } from './DayBar'
import { importAvailable } from './import/api'
import { ImportSheet } from './import/ImportSheet'
import { MemberSheet } from './MemberSheet'
import { type Member, rosterFor, summary } from './roster'
import { useDayRoster } from './useDayRoster'
import './team.css'

/** The people working on one day. Add, change or remove anyone at any time. */
export function TeamScreen() {
  const { date, setDate, members, known, ready } = useDayRoster()
  const [editing, setEditing] = useState<Member | 'new' | null>(null)
  const [importing, setImporting] = useState(false)
  const [canImport, setCanImport] = useState<boolean | null>(null)
  const { toast } = useToast()

  useEffect(() => {
    void importAvailable().then(setCanImport)
  }, [])

  const onDay = useMemo(() => new Set(members.map((m) => m.personId)), [members])
  const isToday = date === todayIso()

  const remove = async (member: Member) => {
    setEditing(null)
    await removeMember(member.id)
    toast({
      message: `Removed ${member.name}`,
      actionLabel: 'Undo',
      onAction: () => void restoreMember(member.id),
    })
  }

  return (
    <div className="fx-team">
      <DayBar date={date} onChange={setDate} />

      {!ready ? null : members.length === 0 ? (
        <>
          <EmptyState
            icon="team"
            title="No team added yet"
            message={`Add the people working ${isToday ? 'today' : formatLong(date)}, one at a time${canImport === false ? '.' : ', or read them from photos of the grid.'}`}
            action={{ label: 'Add team member', onClick: () => setEditing('new') }}
          />
          {canImport === false ? null : (
            <Button icon="plus" onClick={() => setImporting(true)}>
              Import from photos
            </Button>
          )}
        </>
      ) : (
        <>
          <div className="fx-team__head">
            <Text as="h2" variant="title3">
              {summary(members)}
            </Text>
            <div className="fx-team__actions">
              <Button variant="primary" icon="plus" onClick={() => setEditing('new')}>
                Add team member
              </Button>
              {canImport === false ? null : (
                <Button onClick={() => setImporting(true)}>Import from photos</Button>
              )}
            </div>
          </div>
          <ul className="fx-roster">
            {members.map((m) => (
              <li key={m.id}>
                <button
                  type="button"
                  className="fx-roster__row"
                  data-called-out={m.callOut || undefined}
                  onClick={() => setEditing(m)}
                >
                  <span className="fx-roster__who">
                    <Text as="strong" variant="lead">
                      {m.name}
                    </Text>
                    <Text as="span" variant="label" tone="graphite" data>
                      {formatTime(m.startMin)} to {formatTime(m.endMin)}
                    </Text>
                  </span>
                  <span className="fx-roster__tags">
                    {m.callOut ? <Tag tone="over">Called out</Tag> : null}
                    {m.isTl ? <Tag tone="accent">TL</Tag> : null}
                    {m.badges
                      .filter((b) => !(m.isTl && b === 'TL'))
                      .map((b) => (
                        <Tag key={b}>{b}</Tag>
                      ))}
                  </span>
                </button>
                <Rule />
              </li>
            ))}
          </ul>
        </>
      )}

      {importing ? (
        <ImportSheet
          date={date}
          onDateChange={setDate}
          people={known}
          members={members}
          onClose={() => setImporting(false)}
          onApply={(items) => {
            setImporting(false)
            void applyImport(date, items).then(() =>
              toast({ message: `Added ${items.length} to ${formatLong(date)}` }),
            )
          }}
        />
      ) : null}

      {editing ? (
        <MemberSheet
          key={editing === 'new' ? 'new' : editing.id}
          member={editing === 'new' ? null : editing}
          people={known}
          onDay={onDay}
          onClose={() => setEditing(null)}
          onRemove={() => editing !== 'new' && void remove(editing)}
          onSave={(form, personId) => {
            const memberId = editing === 'new' ? undefined : editing.id
            setEditing(null)
            void saveMember({ date, form, memberId, personId, knownPeople: known as never })
          }}
        />
      ) : null}
    </div>
  )
}
