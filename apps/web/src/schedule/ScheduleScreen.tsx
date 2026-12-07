import { type Rules, type Spike, spikeWindows } from '@flexhub/shared'
import { useMemo, useState } from 'react'
import { minuteOfDay } from '../batches/log'
import { minutesIntoDay } from '../batches/timer'
import { Button } from '../design/Button'
import { todayIso } from '../design/date'
import { Menu } from '../design/Menu'
import { Rule } from '../design/Rule'
import { Segmented } from '../design/Segmented'
import { Sheet } from '../design/Sheet'
import { Tag } from '../design/Tag'
import { Text } from '../design/Text'
import { useToast } from '../design/Toast'
import { formatTime } from '../design/time'
import { buildPlan, shiftLength } from '../plan/data'
import { PlanView } from '../plan/PlanView'
import { useSettings } from '../settings/useSettings'
import { EmptyState } from '../shell/EmptyState'
import { useRouter } from '../shell/router'
import { useRows } from '../sync/useRows'
import type { Member } from '../team/roster'
import { useDayRoster } from '../team/useDayRoster'
import { useClock } from '../useClock'
import '../plan/plan.css'
import {
  buildDay,
  markNotTaken,
  markTaken,
  removeEntry,
  removeSpike,
  restoreEntry,
  saveEntry,
  saveForecast,
  saveSpike,
} from './actions'
import { DueView } from './DueView'
import { awayNow, dueNow } from './due'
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
  staleEntries,
} from './model'
import { SpikeSheet } from './SpikeSheet'
import './schedule.css'

type View = 'due' | 'time' | 'person' | 'plan'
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
  const { date, dayId, members, ready } = useDayRoster()
  const entryRows = useRows('scheduleEntries')
  const spikeRows = useRows('spikes')
  const dayRows = useRows('days')
  const { settings } = useSettings()
  const rules = settings.rules
  const now = useClock()
  const isToday = date === todayIso()
  const minutesNow = isToday ? minutesIntoDay(date, now) : null
  // Today opens on what is due; any other day opens on the whole schedule.
  const [view, setView] = useState<View>(() => (date === todayIso() ? 'due' : 'time'))
  const shownView: View = view === 'due' && !isToday ? 'time' : view
  const [target, setTarget] = useState<EntryTarget | null>(null)
  const [spikeEdit, setSpikeEdit] = useState<SpikeRow | 'new' | null>(null)
  const [busy, setBusy] = useState(false)
  const [ask, setAsk] = useState<{ entry: EntryRow; member: Member } | null>(null)
  const [spikesOpen, setSpikesOpen] = useState(false)

  const entries = useMemo(() => entriesFor(dayId, entryRows.rows), [dayId, entryRows.rows])
  const spikes = useMemo(() => spikesFor(dayId, spikeRows.rows), [dayId, spikeRows.rows])
  // Entries of people who have since left the day are not shown.
  const byId = useMemo(() => new Map(members.map((m) => [m.id, m])), [members])
  const shown = useMemo(() => entries.filter((e) => byId.has(e.shiftId)), [entries, byId])
  const missing = missingEntries(members, shown, rules)
  const stale = staleEntries(members, shown, rules).length
  const planned = members.filter((m) => !needs(m, rules).reason).length
  const due = useMemo(
    () => (minutesNow === null ? null : dueNow(members, shown, minutesNow, rules)),
    [members, shown, minutesNow, rules],
  )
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
        rules,
      }),
    [date, day, members, shown, spikes, rules],
  )

  const build = async () => {
    setBusy(true)
    try {
      const r = await buildDay({ date, members, entries, spikes, rules })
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

  const record = (entry: EntryRow, member: Member, at: number) => {
    void markTaken(entry.id, at)
    toast({
      message: `${member.name} ${entry.kind} taken`,
      duration: 3000,
      actionLabel: 'Undo',
      onAction: () => void markNotTaken(entry.id),
    })
  }
  /**
   * One tap marks a break or meal as started, from any view, with Undo. When it was planned long
   * enough ago to be over by now, it asks whether they are going now or it was missed earlier, so
   * a forgotten one does not show as someone on break.
   */
  const take = (entry: EntryRow, member: Member) => {
    const at = Date.now()
    const into = minutesIntoDay(date, at)
    if (into !== null && into - entry.startMin >= entry.lengthMin) setAsk({ entry, member })
    else record(entry, member, at)
  }
  const open = (e: EntryRow) => {
    const member = byId.get(e.shiftId)
    if (member) setTarget({ entry: e, member, kind: e.kind, startMin: e.startMin })
  }

  return (
    <div className="fx-team fx-schedule">
      {/* The controls: on a wide screen they sit in a column beside the list. */}
      <div className="fx-schedule__side">
        {!ready ? null : members.length === 0 ? (
          <EmptyState
            icon="schedule"
            title="No schedule yet"
            message="Add today's team, then generate the break and meal schedule."
            action={{ label: 'Go to Team', onClick: () => navigate('/team') }}
          />
        ) : (
          <>
            {shown.length > 0 ? (
              <div className="fx-schedule__switch">
                <Segmented
                  label="Schedule view"
                  value={shownView}
                  onChange={setView}
                  fullWidth
                  options={[
                    ...(isToday ? [{ value: 'due' as const, label: 'Due' }] : []),
                    { value: 'time' as const, label: 'By time' },
                    { value: 'person' as const, label: 'By person' },
                    { value: 'plan' as const, label: 'Plan' },
                  ]}
                />
                {/* Rebuilding and spikes are rare, so they sit behind one button and the list gets the room. */}
                <Menu
                  label="Schedule options"
                  items={[
                    {
                      label: 'Rebuild',
                      onSelect: () => {
                        if (!busy && planned > 0) void build()
                      },
                    },
                    {
                      label: spikes.length === 0 ? 'Spikes' : `Spikes (${spikes.length})`,
                      onSelect: () => setSpikesOpen(true),
                    },
                  ]}
                />
              </div>
            ) : (
              <div className="fx-schedule__tools">
                <Button
                  variant="primary"
                  disabled={busy || planned === 0}
                  onClick={() => void build()}
                >
                  Build schedule
                </Button>
                <Button onClick={() => setSpikesOpen(true)}>
                  {spikes.length === 0 ? 'Spikes' : `Spikes (${spikes.length})`}
                </Button>
              </div>
            )}
            {shown.length === 0 ? (
              <Text tone="graphite">
                {planned === 0
                  ? 'Nobody on this day needs a schedule.'
                  : `${planned} team ${planned === 1 ? 'member needs' : 'members need'} a break or meal.`}
              </Text>
            ) : missing > 0 || stale > 0 ? (
              <div className="fx-schedule__nudge">
                <Text role="status" className="fx-schedule__warning">
                  {missing > 0
                    ? `${missing} ${missing === 1 ? 'person has' : 'people have'} no break or meal yet. `
                    : ''}
                  {stale > 0
                    ? `${stale} ${stale === 1 ? 'break or meal no longer fits' : 'breaks and meals no longer fit'} the hours someone is working. `
                    : ''}
                </Text>
                <Button
                  variant="primary"
                  disabled={busy || planned === 0}
                  onClick={() => void build()}
                >
                  Rebuild
                </Button>
              </div>
            ) : null}
          </>
        )}
      </div>
      {ready && members.length > 0 && shown.length > 0 ? (
        <section className="fx-schedule__main" aria-label="Schedule">
          {shownView === 'due' && due ? (
            <DueView
              due={due}
              away={awayNow(members, shown, now)}
              onTaken={(item) => take(item.entry, item.member)}
            />
          ) : shownView === 'plan' ? (
            <PlanView
              data={plan}
              onForecast={(opu, sfs) => void saveForecast({ date, opu, sfs })}
            />
          ) : shownView === 'time' ? (
            <ByTime entries={shown} byId={byId} onOpen={open} onTake={isToday ? take : undefined} />
          ) : (
            <ByPerson
              onTake={isToday ? take : undefined}
              rules={rules}
              members={members}
              entries={shown}
              onOpen={open}
              onAdd={(member, kind) =>
                setTarget({ member, kind, startMin: defaultStart(member, kind, rules) })
              }
            />
          )}
          {shownView !== 'plan' ? (
            <Text tone="graphite" variant="label" data>
              At most {most.breaks} on break and {most.meals} on meal at once
            </Text>
          ) : null}
        </section>
      ) : null}

      {ask ? (
        <Sheet
          open
          title={`${ask.member.name} ${ask.entry.kind}`}
          onClose={() => setAsk(null)}
          footer={
            <>
              <Button
                onClick={() => {
                  const { entry, member } = ask
                  setAsk(null)
                  record(entry, member, plannedAt(date, entry))
                }}
              >
                Already taken
              </Button>
              <Button
                variant="primary"
                onClick={() => {
                  const { entry, member } = ask
                  setAsk(null)
                  record(entry, member, Date.now())
                }}
              >
                Going now
              </Button>
            </>
          }
        >
          <Text data>
            Planned for {formatTime(ask.entry.startMin)}. Was it already taken, or are they going
            now?
          </Text>
        </Sheet>
      ) : null}
      {spikesOpen ? (
        <Sheet
          open
          title="Spikes"
          onClose={() => setSpikesOpen(false)}
          footer={
            <Button variant="primary" icon="plus" onClick={() => setSpikeEdit('new')}>
              Add spike
            </Button>
          }
        >
          {spikes.length === 0 ? (
            <Text tone="graphite">
              None. Add the times that need extra help, so breaks stay out of them.
            </Text>
          ) : (
            <SpikeList spikes={spikes} onOpen={setSpikeEdit} />
          )}
        </Sheet>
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
          rules={rules}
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
          onSave={(startMin, locked, taken) => {
            const id = target.entry?.id
            if (id && taken !== (target.entry?.takenAt != null)) {
              // Marking one taken after its time has passed means it already happened, so it must not
              // show them as away.
              const over =
                minutesNow !== null &&
                target.entry &&
                minutesNow - target.entry.startMin >= target.entry.lengthMin
              void (taken
                ? markTaken(id, over && target.entry ? plannedAt(date, target.entry) : Date.now())
                : markNotTaken(id))
            }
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

/** The moment a break or meal was planned to start, on its day. */
function plannedAt(date: string, entry: EntryRow): number {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1).getTime() + entry.startMin * 60_000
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
  onTake,
}: {
  entries: readonly EntryRow[]
  byId: ReadonlyMap<string, Member>
  onOpen: (e: EntryRow) => void
  /** Given on today only, when a break or meal can be marked as started. */
  onTake?: (e: EntryRow, member: Member) => void
}) {
  const sorted = [...entries].sort(
    (a, b) => a.startMin - b.startMin || a.kind.localeCompare(b.kind),
  )
  return (
    <ul className="fx-roster fx-roster--columns">
      {sorted.map((e) => (
        <li key={e.id} className="fx-roster__item">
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
            {e.takenAt !== null ? (
              <Tag>Taken {formatTime(minuteOfDay(e.takenAt))}</Tag>
            ) : e.locked ? (
              <Tag tone="accent">Kept</Tag>
            ) : null}
          </button>
          {onTake && e.takenAt === null && byId.get(e.shiftId) ? (
            <Button
              aria-label={`${byId.get(e.shiftId)?.name} ${e.kind} taken`}
              onClick={() => onTake(e, byId.get(e.shiftId) as Member)}
            >
              Taken
            </Button>
          ) : null}
          <Rule />
        </li>
      ))}
    </ul>
  )
}

function ByPerson({
  onTake,
  rules,
  members,
  entries,
  onOpen,
  onAdd,
}: {
  onTake?: (e: EntryRow, member: Member) => void
  rules: Rules
  members: readonly Member[]
  entries: readonly EntryRow[]
  onOpen: (e: EntryRow) => void
  onAdd: (member: Member, kind: 'break' | 'meal') => void
}) {
  return (
    <ul className="fx-roster fx-roster--columns">
      {members.map((m) => {
        const need = needs(m, rules)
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
                    <div key={kind} className="fx-schedule__pick">
                      <Button variant="quiet" onClick={() => onOpen(e)}>
                        {label} {formatTime(e.startMin)}
                        {e.takenAt !== null ? ', taken' : ''}
                      </Button>
                      {onTake && e.takenAt === null ? (
                        <Button aria-label={`${m.name} ${kind} taken`} onClick={() => onTake(e, m)}>
                          Taken
                        </Button>
                      ) : null}
                    </div>
                  ) : (
                    <Button key={kind} variant="quiet" icon="plus" onClick={() => onAdd(m, kind)}>
                      Add {label.toLowerCase()}
                    </Button>
                  )
                })
            )}
            <Rule />
          </li>
        )
      })}
    </ul>
  )
}
