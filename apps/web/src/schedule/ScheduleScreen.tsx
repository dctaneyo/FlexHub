import { type Spike, spikeWindows } from '@flexhub/shared'
import { useMemo, useState } from 'react'
import { Button } from '../design/Button'
import { Rule } from '../design/Rule'
import { Segmented } from '../design/Segmented'
import { Tag } from '../design/Tag'
import { Text } from '../design/Text'
import { useToast } from '../design/Toast'
import { formatTime } from '../design/time'
import { buildPlan, shiftLength } from '../plan/data'
import { PlanView } from '../plan/PlanView'
import { EmptyState } from '../shell/EmptyState'
import { useRouter } from '../shell/router'
import { useRows } from '../sync/useRows'
import { DayBar } from '../team/DayBar'
import type { Member } from '../team/roster'
import { useDayRoster } from '../team/useDayRoster'
import '../plan/plan.css'
import {
  buildDay,
  removeEntry,
  removeSpike,
  restoreEntry,
  saveEntry,
  saveForecast,
  saveSpike,
} from './actions'
import { EntrySheet, type EntryTarget } from './EntrySheet'
import {
  defaultStart,
  type EntryRow,
  entriesFor,
  missingEntries,
  needs,
  peaks,
  type SpikeRow,
  spikesFor,
} from './model'
import { SpikeSheet } from './SpikeSheet'
import './schedule.css'

type View = 'time' | 'person' | 'plan'
const SKIPPED = {
  'team-lead': 'Team lead, no schedule needed',
  'called-out': 'Called out',
  'self-scheduled': 'Schedules their own breaks',
  'under-4-hours': 'Under 4 hours, no break',
} as const

/** The day's breaks and meals: build them, see them by time or by person, adjust any of them. */
export function ScheduleScreen() {
  const { navigate } = useRouter()
  const { toast } = useToast()
  const { date, setDate, dayId, members, ready } = useDayRoster()
  const entryRows = useRows('scheduleEntries')
  const spikeRows = useRows('spikes')
  const dayRows = useRows('days')
  const [view, setView] = useState<View>('time')
  const [target, setTarget] = useState<EntryTarget | null>(null)
  const [spikeEdit, setSpikeEdit] = useState<SpikeRow | 'new' | null>(null)
  const [busy, setBusy] = useState(false)

  const entries = useMemo(() => entriesFor(dayId, entryRows.rows), [dayId, entryRows.rows])
  const spikes = useMemo(() => spikesFor(dayId, spikeRows.rows), [dayId, spikeRows.rows])
  // Entries of people who have since left the day are not shown.
  const byId = useMemo(() => new Map(members.map((m) => [m.id, m])), [members])
  const shown = useMemo(() => entries.filter((e) => byId.has(e.shiftId)), [entries, byId])
  const missing = missingEntries(members, shown)
  const planned = members.filter((m) => !needs(m).reason).length
  const most = peaks(shown)
  const day = dayRows.rows.find((r) => r.id === dayId)
  const plan = useMemo(
    () =>
      buildPlan({
        date,
        forecastOpu: String(day?.fields.forecastOpu ?? ''),
        forecastSfs: String(day?.fields.forecastSfs ?? ''),
        members,
        entries: shown,
        spikes,
      }),
    [date, day, members, shown, spikes],
  )

  const build = async () => {
    setBusy(true)
    try {
      const r = await buildDay({ date, members, entries, spikes })
      toast({
        message:
          r.problems > 0
            ? `Built, but ${r.problems} could not be placed inside the rules.`
            : 'Schedule built.',
      })
    } finally {
      setBusy(false)
    }
  }

  const open = (e: EntryRow) => {
    const member = byId.get(e.shiftId)
    if (member) setTarget({ entry: e, member, kind: e.kind, startMin: e.startMin })
  }

  return (
    <div className="fx-team fx-schedule">
      {/* The controls: on a wide screen they sit in a column beside the list. */}
      <div className="fx-schedule__side">
        <DayBar date={date} onChange={setDate} />
        {!ready ? null : members.length === 0 ? (
          <EmptyState
            icon="schedule"
            title="No schedule yet"
            message="Add today's team, then generate the break and meal schedule."
            action={{ label: 'Go to Team', onClick: () => navigate('/team') }}
          />
        ) : (
          <>
            <section className="fx-schedule__section" aria-labelledby="spikes-h">
              <div className="fx-schedule__head">
                <Text as="h2" variant="title3" id="spikes-h">
                  Spikes
                </Text>
                <Button icon="plus" onClick={() => setSpikeEdit('new')}>
                  Add spike
                </Button>
              </div>
              {spikes.length === 0 ? (
                <Text tone="graphite">
                  None. Add the times that need extra help, so breaks stay out of them.
                </Text>
              ) : (
                <SpikeList spikes={spikes} onOpen={setSpikeEdit} />
              )}
            </section>

            <div className="fx-schedule__section">
              <div className="fx-schedule__head">
                <Text as="h2" variant="title3" id="plan-h">
                  {shown.length === 0
                    ? 'Breaks and meals'
                    : `${most.breaks} on break, ${most.meals} on meal at most`}
                </Text>
                <Button
                  variant="primary"
                  disabled={busy || planned === 0}
                  onClick={() => void build()}
                >
                  {shown.length === 0 ? 'Build schedule' : 'Rebuild'}
                </Button>
              </div>
              {shown.length === 0 ? (
                <Text tone="graphite">
                  {planned === 0
                    ? 'Nobody on this day needs a schedule.'
                    : `${planned} team ${planned === 1 ? 'member needs' : 'members need'} a break or meal.`}
                </Text>
              ) : missing > 0 ? (
                <Text role="status" className="fx-schedule__warning">
                  {missing} {missing === 1 ? 'person has' : 'people have'} no break or meal yet.
                  Rebuild to add them.
                </Text>
              ) : (
                <Text tone="graphite">
                  Tap a break or meal to move it. Moved ones stay put when you rebuild.
                </Text>
              )}
              {shown.length > 0 ? (
                <Segmented
                  label="Schedule view"
                  value={view}
                  onChange={setView}
                  fullWidth
                  options={[
                    { value: 'time', label: 'By time' },
                    { value: 'person', label: 'By person' },
                    { value: 'plan', label: 'Plan' },
                  ]}
                />
              ) : null}
            </div>
          </>
        )}
      </div>
      {ready && members.length > 0 && shown.length > 0 ? (
        <section className="fx-schedule__main" aria-labelledby="plan-h">
          {view === 'plan' ? (
            <PlanView
              data={plan}
              onForecast={(opu, sfs) => void saveForecast({ date, opu, sfs })}
            />
          ) : view === 'time' ? (
            <ByTime entries={shown} byId={byId} onOpen={open} />
          ) : (
            <ByPerson
              members={members}
              entries={shown}
              onOpen={open}
              onAdd={(member, kind) =>
                setTarget({ member, kind, startMin: defaultStart(member, kind) })
              }
            />
          )}
        </section>
      ) : null}

      {spikeEdit ? (
        <SpikeSheet
          key={spikeEdit === 'new' ? 'new' : spikeEdit.id}
          spike={spikeEdit === 'new' ? null : spikeEdit}
          onClose={() => setSpikeEdit(null)}
          onRemove={() => {
            if (spikeEdit !== 'new') void removeSpike(spikeEdit.id)
            setSpikeEdit(null)
          }}
          onSave={(startMin, delta) => {
            void saveSpike({
              date,
              id: spikeEdit === 'new' ? undefined : spikeEdit.id,
              startMin,
              delta,
            })
            setSpikeEdit(null)
          }}
        />
      ) : null}

      {target ? (
        <EntrySheet
          key={target.entry?.id ?? `${target.member.id}-${target.kind}`}
          target={target}
          spikes={spikes}
          siblings={shown.filter((s) => s.shiftId === target.member.id)}
          onClose={() => setTarget(null)}
          onRemove={() => {
            const entry = target.entry
            setTarget(null)
            if (!entry) return
            void removeEntry(entry.id)
            toast({
              message: `Removed ${target.kind} for ${target.member.name}`,
              actionLabel: 'Undo',
              onAction: () => void restoreEntry(entry.id),
            })
          }}
          onSave={(startMin, locked) => {
            void saveEntry({
              date,
              id: target.entry?.id,
              shiftId: target.member.id,
              kind: target.kind,
              startMin,
              lengthMin: target.kind === 'break' ? 15 : 30,
              locked,
            })
            setTarget(null)
          }}
        />
      ) : null}
    </div>
  )
}

function SpikeList({
  spikes,
  onOpen,
}: {
  spikes: readonly SpikeRow[]
  onOpen: (s: SpikeRow) => void
}) {
  const windows = spikeWindows(spikes as readonly Spike[])
  return (
    <ul className="fx-roster">
      {spikes.map((s, i) => (
        <li key={s.id}>
          <button type="button" className="fx-roster__row" onClick={() => onOpen(s)}>
            <span className="fx-roster__who">
              <Text as="strong" variant="lead" data>
                {formatTime(s.startMin)} to {formatTime(windows[i]?.to ?? s.startMin + 60)}
              </Text>
              <Text as="span" variant="label" tone="graphite">
                {s.delta} more needed
              </Text>
            </span>
          </button>
          <Rule />
        </li>
      ))}
    </ul>
  )
}

function ByTime({
  entries,
  byId,
  onOpen,
}: {
  entries: readonly EntryRow[]
  byId: ReadonlyMap<string, Member>
  onOpen: (e: EntryRow) => void
}) {
  const sorted = [...entries].sort(
    (a, b) => a.startMin - b.startMin || a.kind.localeCompare(b.kind),
  )
  return (
    <ul className="fx-roster fx-roster--columns">
      {sorted.map((e) => (
        <li key={e.id}>
          <button
            type="button"
            className="fx-roster__row fx-schedule__entry"
            onClick={() => onOpen(e)}
          >
            <Text as="span" variant="lead" data className="fx-schedule__time">
              {formatTime(e.startMin)}
            </Text>
            <span className="fx-roster__who">
              <Text as="strong" variant="lead">
                {byId.get(e.shiftId)?.name}
              </Text>
              <Text as="span" variant="label" tone="graphite">
                {e.kind === 'break' ? 'Break, 15 min' : 'Meal, 30 min'}
                {e.reason ? `. ${e.reason}` : ''}
              </Text>
            </span>
            {e.locked ? <Tag tone="accent">Kept</Tag> : null}
          </button>
          <Rule />
        </li>
      ))}
    </ul>
  )
}

function ByPerson({
  members,
  entries,
  onOpen,
  onAdd,
}: {
  members: readonly Member[]
  entries: readonly EntryRow[]
  onOpen: (e: EntryRow) => void
  onAdd: (member: Member, kind: 'break' | 'meal') => void
}) {
  return (
    <ul className="fx-roster fx-roster--columns">
      {members.map((m) => {
        const need = needs(m)
        const mine = entries.filter((e) => e.shiftId === m.id)
        return (
          <li key={m.id} className="fx-schedule__person">
            <Text as="strong" variant="lead">
              {m.name}{' '}
              <Text as="span" variant="label" tone="graphite" data>
                {formatTime(m.startMin)} to {formatTime(m.endMin)} (
                {shiftLength(m.startMin, m.endMin)} hrs)
              </Text>
            </Text>
            {need.reason ? (
              <Text variant="label" tone="graphite">
                {SKIPPED[need.reason]}
              </Text>
            ) : (
              (['break', 'meal'] as const)
                .filter((kind) => (kind === 'break' ? need.break : need.meal))
                .map((kind) => {
                  const e = mine.find((x) => x.kind === kind)
                  const label = kind === 'break' ? 'Break' : 'Meal'
                  return e ? (
                    <Button key={kind} variant="quiet" onClick={() => onOpen(e)}>
                      {label} {formatTime(e.startMin)}
                    </Button>
                  ) : (
                    <Button key={kind} variant="quiet" icon="plus" onClick={() => onAdd(m, kind)}>
                      Add {label.toLowerCase()}
                    </Button>
                  )
                })
            )}
            {!need.reason && !need.meal ? (
              <Text variant="label" tone="graphite">
                Meal --- (under 6 hours)
              </Text>
            ) : null}
            <Rule />
          </li>
        )
      })}
    </ul>
  )
}
