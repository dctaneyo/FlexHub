import { useEffect, useMemo, useState } from 'react'
import { minutesIntoDay } from '../batches/timer'
import { Button } from '../design/Button'
import { ConfirmDialog } from '../design/ConfirmDialog'
import { formatLong, todayIso } from '../design/date'
import { Menu } from '../design/Menu'
import { Rule } from '../design/Rule'
import { Switch } from '../design/Switch'
import { Tag } from '../design/Tag'
import { Text } from '../design/Text'
import { useToast } from '../design/Toast'
import { formatTime } from '../design/time'
import { awayNow } from '../schedule/due'
import { entriesFor } from '../schedule/model'
import { EmptyState } from '../shell/EmptyState'
import { useRouter } from '../shell/router'
import { useRows } from '../sync/useRows'
import { useClock } from '../useClock'
import { applyImport, removeMember, restoreMember, saveMember, setSfs } from './actions'
import { clearDay, type DayClear, describeClear, inspectDay, restoreDay } from './clearDay'
import { importAvailable } from './import/api'
import { ImportSheet } from './import/ImportSheet'
import { MemberSheet } from './MemberSheet'
import { quickActions } from './quick'
import { type Member, summary } from './roster'
import { SfsSheet } from './SfsSheet'
import { useDayRoster } from './useDayRoster'
import { useQuickRun } from './useQuickRun'
import './team.css'

/** The people working on one day. Add, change or remove anyone at any time. */
export function TeamScreen() {
  const { navigate } = useRouter()
  const { date, setDate, dayId, members, known, ready } = useDayRoster()
  const runQuick = useQuickRun(date, dayId, members)
  const minutesNowOrNull = () => (date === todayIso() ? minutesIntoDay(date, Date.now()) : null)
  const entryRows = useRows('scheduleEntries')
  const now = useClock(30_000)
  const [editing, setEditing] = useState<Member | 'new' | null>(null)
  const [importing, setImporting] = useState(false)
  const [picking, setPicking] = useState(false)
  const [clearing, setClearing] = useState<DayClear | null>(null)
  const [alsoPeople, setAlsoPeople] = useState(true)
  const [canImport, setCanImport] = useState<boolean | null>(null)
  const { toast } = useToast()

  useEffect(() => {
    void importAvailable().then(setCanImport)
  }, [])

  // Who is out on a break or meal right now, shown on their row so Team agrees with Floor.
  const awayById = useMemo(
    () =>
      new Map(
        date === todayIso()
          ? awayNow(members, entriesFor(dayId, entryRows.rows), now).map((a) => [
              a.member.id,
              a.entry.kind,
            ])
          : [],
      ),
    [date, dayId, members, entryRows.rows, now],
  )
  const onDay = useMemo(() => new Set(members.map((m) => m.personId)), [members])
  const isToday = date === todayIso()

  /** Starts the day over: everything on it goes, and Undo brings it all back. */
  const confirmClear = async () => {
    if (!clearing) return
    const c = clearing
    const withPeople = alsoPeople && c.people.length > 0
    setClearing(null)
    await clearDay(c, { people: withPeople })
    toast({
      message: `Cleared ${formatLong(date)}`,
      duration: 8000,
      actionLabel: 'Undo',
      onAction: () => void restoreDay(c, { people: withPeople }),
    })
  }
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
      {!ready ? null : members.length === 0 ? (
        <>
          <EmptyState
            icon="team"
            title="No team added yet"
            message={
              canImport === false
                ? `Add the people working ${isToday ? 'today' : formatLong(date)}, one at a time.`
                : `Read the grid from photos, or add the people working ${isToday ? 'today' : formatLong(date)} one at a time.`
            }
            action={
              canImport === false
                ? { label: 'Add TM', icon: 'plus', onClick: () => setEditing('new') }
                : {
                    label: 'Import',
                    icon: 'import',
                    ariaLabel: 'Import from photos',
                    onClick: () => setImporting(true),
                  }
            }
          />
          {canImport === false ? null : (
            <Button icon="plus" onClick={() => setEditing('new')}>
              Add TM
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
              {/* The daily start is reading the grid, so that is the main button when it is there. */}
              {canImport === false ? null : (
                <Button
                  variant="primary"
                  icon="import"
                  aria-label="Import from photos"
                  onClick={() => setImporting(true)}
                >
                  Import
                </Button>
              )}
              <Button
                variant={canImport === false ? 'primary' : 'secondary'}
                icon="plus"
                onClick={() => setEditing('new')}
              >
                Add TM
              </Button>
              <Button onClick={() => setPicking(true)}>SFS team</Button>
            </div>
          </div>
          <ul className="fx-roster fx-roster--columns">
            {members.map((m) => (
              <li key={m.id} className="fx-roster__item">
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
                      {m.partnerId
                        ? ` · with ${members.find((o) => o.id === m.partnerId)?.name ?? ''}`
                        : ''}
                    </Text>
                  </span>
                  <span className="fx-roster__tags">
                    {m.callOut ? <Tag tone="over">Called out</Tag> : null}
                    {awayById.has(m.id) ? <Tag>On {awayById.get(m.id)}</Tag> : null}
                    {m.isTl ? <Tag tone="accent">TL</Tag> : null}
                    {m.sfs ? <Tag tone="accent">SFS</Tag> : null}
                    {m.training ? <Tag tone="watch">Training</Tag> : null}
                    {m.arrivedMin !== null ? (
                      <Tag tone="watch">
                        {m.arrivedMin > m.startMin ? 'Late' : 'Early'} {formatTime(m.arrivedMin)}
                      </Tag>
                    ) : null}
                    {m.leftMin !== null ? (
                      <Tag tone="watch">
                        {minutesNowOrNull() !== null && m.leftMin <= (minutesNowOrNull() as number)
                          ? 'Left'
                          : 'Leaves'}{' '}
                        {formatTime(m.leftMin)}
                      </Tag>
                    ) : null}
                    {m.badges
                      .filter((b) => !(m.isTl && b === 'TL'))
                      .map((b) => (
                        <Tag key={b}>{b}</Tag>
                      ))}
                  </span>
                </button>
                <Menu
                  label={`Quick actions for ${m.name}`}
                  items={quickActions(m, minutesNowOrNull()).map((a) => ({
                    label: a.label,
                    destructive: a.destructive,
                    // The time is read when you tap, not when the screen was last drawn.
                    onSelect: () =>
                      void runQuick(
                        m,
                        quickActions(m, minutesNowOrNull()).find((x) => x.id === a.id) ?? a,
                      ),
                  }))}
                />
                <Rule />
              </li>
            ))}
          </ul>
        </>
      )}

      {members.length > 0 ? (
        <div className="fx-team__danger">
          <Button
            variant="quiet"
            onClick={() => {
              setAlsoPeople(true)
              void inspectDay(date).then(setClearing)
            }}
          >
            Clear this day…
          </Button>
        </div>
      ) : null}
      <ConfirmDialog
        open={clearing !== null}
        title={`Clear ${formatLong(date)}?`}
        message={
          clearing
            ? `This removes ${describeClear(clearing)}. It starts the day over; nothing on other days changes.`
            : ''
        }
        confirmLabel="Clear day"
        destructive
        onConfirm={() => void confirmClear()}
        onCancel={() => setClearing(null)}
      >
        {clearing && clearing.people.length > 0 ? (
          <Switch
            label={`Also remove ${clearing.people.length === 1 ? '1 person' : `${clearing.people.length} people`} who ${clearing.people.length === 1 ? 'is' : 'are'} on no other day`}
            checked={alsoPeople}
            onChange={setAlsoPeople}
          />
        ) : null}
      </ConfirmDialog>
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

      {picking ? (
        <SfsSheet
          members={members}
          onClose={() => setPicking(false)}
          onSave={(shiftId, on) => void setSfs([shiftId], on)}
        />
      ) : null}

      {editing ? (
        <MemberSheet
          key={editing === 'new' ? 'new' : editing.id}
          member={editing === 'new' ? null : editing}
          people={known}
          onDay={onDay}
          partnerOptions={members
            .filter((o) => (editing === 'new' || o.id !== editing.id) && !o.isTl && !o.callOut)
            .map((o) => ({ id: o.id, label: o.name }))}
          onProfile={() => {
            if (editing === 'new') return
            const personId = editing.personId
            setEditing(null)
            navigate(`/team/${personId}`)
          }}
          nowMin={date === todayIso() ? minutesIntoDay(date, Date.now()) : null}
          onClose={() => setEditing(null)}
          onRemove={() => editing !== 'new' && void remove(editing)}
          onSave={(form, personId) => {
            const memberId = editing === 'new' ? undefined : editing.id
            setEditing(null)
            void saveMember({ date, form, memberId, personId, knownPeople: known, members })
          }}
        />
      ) : null}
    </div>
  )
}
