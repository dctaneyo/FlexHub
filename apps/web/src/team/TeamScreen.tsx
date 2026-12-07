import { useEffect, useMemo, useState } from 'react'
import { minutesIntoDay } from '../batches/timer'
import { Button } from '../design/Button'
import { formatLong, todayIso } from '../design/date'
import { Menu } from '../design/Menu'
import { Rule } from '../design/Rule'
import { Tag } from '../design/Tag'
import { Text } from '../design/Text'
import { useToast } from '../design/Toast'
import { formatTime } from '../design/time'
import { useRebuild } from '../schedule/useRebuild'
import { EmptyState } from '../shell/EmptyState'
import { useRouter } from '../shell/router'
import {
  applyImport,
  quickUpdate,
  removeMember,
  restoreMember,
  saveMember,
  setSfs,
} from './actions'
import { DayBar } from './DayBar'
import { importAvailable } from './import/api'
import { ImportSheet } from './import/ImportSheet'
import { MemberSheet } from './MemberSheet'
import { type QuickAction, type QuickPatch, quickActions } from './quick'
import { type Member, summary } from './roster'
import { SfsSheet } from './SfsSheet'
import { useDayRoster } from './useDayRoster'
import './team.css'

/** The people working on one day. Add, change or remove anyone at any time. */
export function TeamScreen() {
  const { navigate } = useRouter()
  const { date, setDate, dayId, members, known, ready } = useDayRoster()
  const rebuild = useRebuild(date, dayId, members)
  const minutesNowOrNull = () => (date === todayIso() ? minutesIntoDay(date, Date.now()) : null)
  const [editing, setEditing] = useState<Member | 'new' | null>(null)
  const [importing, setImporting] = useState(false)
  const [picking, setPicking] = useState(false)
  const [canImport, setCanImport] = useState<boolean | null>(null)
  const { toast } = useToast()

  useEffect(() => {
    void importAvailable().then(setCanImport)
  }, [])

  const onDay = useMemo(() => new Set(members.map((m) => m.personId)), [members])
  const isToday = date === todayIso()

  /**
   * One tap from a roster row. When a schedule exists the breaks and meals are brought up to date
   * in the same step, leaving what has already happened alone, and Undo puts both back.
   */
  const runQuick = async (m: Member, action: QuickAction) => {
    const before = Object.fromEntries(
      Object.keys(action.patch).map((k) => [k, m[k as keyof Member]]),
    ) as QuickPatch
    const apply = (list: readonly Member[], patch: QuickPatch) =>
      list.map((x) => (x.id === m.id ? { ...x, ...patch } : x))
    await quickUpdate(m.id, action.patch)
    const rebuilt = action.affectsSchedule && rebuild.hasSchedule
    if (rebuilt) await rebuild.rebuild(apply(members, action.patch))
    toast({
      message: rebuilt ? `${action.message}. Schedule updated.` : action.message,
      actionLabel: 'Undo',
      onAction: () => {
        void (async () => {
          await quickUpdate(m.id, before)
          if (rebuilt) await rebuild.rebuild(apply(members, before))
        })()
      },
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
                    {m.isTl ? <Tag tone="accent">TL</Tag> : null}
                    {m.sfs ? <Tag tone="accent">SFS</Tag> : null}
                    {m.training ? <Tag tone="watch">Training</Tag> : null}
                    {m.arrivedMin !== null ? (
                      <Tag tone="watch">
                        {m.arrivedMin > m.startMin ? 'Late' : 'Early'} {formatTime(m.arrivedMin)}
                      </Tag>
                    ) : null}
                    {m.leftMin !== null ? (
                      <Tag tone="watch">Leaves {formatTime(m.leftMin)}</Tag>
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
