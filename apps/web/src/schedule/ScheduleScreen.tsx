import { type Rules, type Spike, spikeWindows } from '@flexhub/shared'
import { useMemo, useState } from 'react'
import { minuteOfDay } from '../batches/log'
import { minutesIntoDay } from '../batches/timer'
import { Button } from '../design/Button'
import { todayIso } from '../design/date'
import { Icon } from '../design/Icon'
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
import { useLayout } from '../shell/useLayout'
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
  setIgnoredWarnings,
} from './actions'
import { useCarriedOver } from './carried'
import { EntrySheet, type EntryTarget } from './EntrySheet'
import {
  defaultStart,
  type EntryRow,
  entriesFor,
  needs,
  peaks,
  plannedAt,
  type SpikeRow,
  spikesFor,
} from './model'
import { SpikeSheet } from './SpikeSheet'
import { timelineRange } from './span'
import { Timeline } from './Timeline'
import { readIgnored, scheduleWarnings, writeIgnored } from './warnings'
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
  const { date, dayId, members, ready } = useDayRoster()
  const entryRows = useRows('scheduleEntries')
  const spikeRows = useRows('spikes')
  const dayRows = useRows('days')
  const { settings } = useSettings()
  const rules = settings.rules
  const now = useClock()
  // A tablet or desktop has room for the day on one page; a phone keeps the list.
  const roomy = useLayout() !== 'phone'
  const carried = useCarriedOver(date)
  const isToday = date === todayIso()
  const minutesNow = isToday ? minutesIntoDay(date, now) : null
  // Floor is where breaks and meals get sent out, so this screen is for the plan: opens by time.
  const [view, setView] = useState<View>('time')
  const shownView: View = view
  // The day before may have people still working into this one, even with no team of its own.
  const overnightOnly = ready && members.length === 0 && carried.length > 0 && roomy
  const [target, setTarget] = useState<EntryTarget | null>(null)
  const [spikeEdit, setSpikeEdit] = useState<SpikeRow | 'new' | null>(null)
  const [busy, setBusy] = useState(false)
  const [spikesOpen, setSpikesOpen] = useState(false)

  const entries = useMemo(() => entriesFor(dayId, entryRows.rows), [dayId, entryRows.rows])
  const spikes = useMemo(() => spikesFor(dayId, spikeRows.rows), [dayId, spikeRows.rows])
  // Entries of people who have since left the day are not shown.
  const byId = useMemo(() => new Map(members.map((m) => [m.id, m])), [members])
  const shown = useMemo(() => entries.filter((e) => byId.has(e.shiftId)), [entries, byId])
  // Each thing that does not add up, in words; any that were told to be ignored are set aside.
  const warnings = useMemo(() => scheduleWarnings(members, shown, rules), [members, shown, rules])
  const planned = members.filter((m) => !needs(m, rules).reason).length
  const most = peaks(shown)
  const day = dayRows.rows.find((r) => r.id === dayId)
  const ignored = useMemo(() => readIgnored(day?.fields.ignoredWarnings), [day])
  const visible = warnings.filter((w) => !ignored.has(w.id))
  const ignoredCount = warnings.length - visible.length
  // A long list would push the schedule off the screen, so three show and the rest are a tap away.
  const [allWarnings, setAllWarnings] = useState(false)
  const FEW = 3
  const ignoreAll = () => {
    const before = writeIgnored(ignored)
    void setIgnoredWarnings(date, writeIgnored([...ignored, ...visible.map((w) => w.id)]))
    toast({
      message: 'Ignoring these warnings for this day',
      actionLabel: 'Undo',
      onAction: () => void setIgnoredWarnings(date, before),
    })
  }
  const showAgain = () => {
    // Forget the ones that still apply; keep the rest in case they come back.
    const live = new Set(warnings.map((w) => w.id))
    void setIgnoredWarnings(date, writeIgnored([...ignored].filter((id) => !live.has(id))))
  }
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

  /** A block dragged to a new time: it is kept there, and Undo puts it back. */
  const move = (entry: EntryRow, startMin: number) => {
    const member = byId.get(entry.shiftId)
    const save = (at: number, locked: boolean) =>
      saveEntry({
        date,
        id: entry.id,
        shiftId: entry.shiftId,
        kind: entry.kind,
        startMin: at,
        lengthMin: entry.lengthMin,
        locked,
      })
    void save(startMin, true)
    toast({
      message: `${member?.name ?? 'Team member'} ${entry.kind} moved to ${formatTime(startMin)}`,
      actionLabel: 'Undo',
      onAction: () => void save(entry.startMin, entry.locked),
    })
  }
  const open = (e: EntryRow) => {
    const member = byId.get(e.shiftId)
    if (member) setTarget({ entry: e, member, kind: e.kind, startMin: e.startMin })
  }

  return (
    <div className="fx-team fx-schedule">
      {/* The controls: on a wide screen they sit in a column beside the list. */}
      <div className="fx-schedule__side">
        {!ready ? null : members.length === 0 && overnightOnly ? (
          <Text tone="graphite">Only people still working from the day before.</Text>
        ) : members.length === 0 ? (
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
                  iconOnly
                  options={[
                    {
                      value: 'time' as const,
                      label: roomy ? 'Timeline' : 'By time',
                      icon: 'timeline' as const,
                    },
                    { value: 'person' as const, label: 'By person', icon: 'person' as const },
                    { value: 'plan' as const, label: 'Plan', icon: 'plan' as const },
                  ]}
                />
                {/* Spikes shape every rebuild, so they are always in reach. */}
                <Button onClick={() => setSpikesOpen(true)}>
                  {spikes.length === 0 ? 'Spikes' : `Spikes (${spikes.length})`}
                </Button>
                <Menu
                  label="Schedule options"
                  items={[
                    {
                      label: 'Rebuild',
                      onSelect: () => {
                        if (!busy && planned > 0) void build()
                      },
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
            ) : visible.length > 0 ? (
              <div className="fx-schedule__nudge" role="status">
                <ul className="fx-schedule__warnings">
                  {(allWarnings ? visible : visible.slice(0, FEW)).map((w) => (
                    <li key={w.id}>{w.text}</li>
                  ))}
                </ul>
                <div className="fx-schedule__fixes">
                  <Button
                    variant="quiet"
                    disabled={busy || planned === 0}
                    onClick={() => void build()}
                  >
                    Rebuild
                  </Button>
                  <Button variant="quiet" onClick={ignoreAll}>
                    Ignore
                  </Button>
                  {visible.length > FEW ? (
                    <Button variant="quiet" onClick={() => setAllWarnings((v) => !v)}>
                      {allWarnings ? 'Show fewer' : `Show all ${visible.length}`}
                    </Button>
                  ) : null}
                </div>
              </div>
            ) : ignoredCount > 0 ? (
              <div className="fx-schedule__nudge" data-quiet="true">
                <Text tone="graphite" variant="label">
                  {ignoredCount === 1 ? '1 warning ignored' : `${ignoredCount} warnings ignored`}{' '}
                  for this day.
                </Text>
                <Button variant="quiet" onClick={showAgain}>
                  Show
                </Button>
              </div>
            ) : null}
          </>
        )}
      </div>
      {ready && ((members.length > 0 && shown.length > 0) || overnightOnly) ? (
        <section className="fx-schedule__main" aria-label="Schedule">
          {shownView === 'plan' && !overnightOnly ? (
            <PlanView
              data={plan}
              onForecast={(opu, sfs) => void saveForecast({ date, opu, sfs })}
            />
          ) : shownView === 'time' || overnightOnly ? (
            roomy ? (
              <Timeline
                members={members}
                entries={shown}
                carried={carried}
                range={timelineRange(members, shown, carried.length > 0)}
                spikes={spikeWindows(spikes as readonly Spike[], rules.spikeLength)}
                nowMin={minutesNow}
                onOpen={open}
                onMove={move}
              />
            ) : (
              <ByTime entries={shown} byId={byId} onOpen={open} />
            )
          ) : (
            <ByPerson
              rules={rules}
              members={members}
              entries={shown}
              onOpen={open}
              onAdd={(member, kind) =>
                setTarget({ member, kind, startMin: defaultStart(member, kind, rules) })
              }
            />
          )}
          {shownView !== 'plan' && !overnightOnly ? (
            <Text tone="graphite" variant="label" data>
              At most {most.breaks} on break and {most.meals} on meal at once
              {roomy && shownView === 'time'
                ? '. Click a block to edit it, or drag it to move it in 15 minute steps.'
                : ''}
            </Text>
          ) : null}
        </section>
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
            ) : e.skippedAt != null ? (
              <Tag>Skipped</Tag>
            ) : e.locked ? (
              <Tag tone="accent">Kept</Tag>
            ) : null}
          </button>
          <Rule />
        </li>
      ))}
    </ul>
  )
}

function ByPerson({
  rules,
  members,
  entries,
  onOpen,
  onAdd,
}: {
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
                    <div
                      key={kind}
                      className="fx-schedule__pick"
                      data-done={e.takenAt !== null || e.skippedAt != null ? 'true' : undefined}
                    >
                      <Button variant="quiet" onClick={() => onOpen(e)}>
                        {label} {formatTime(e.startMin)}
                        {e.takenAt !== null ? (
                          <>
                            <Icon name="check" size="sm" />
                            <span className="fx-visually-hidden">, taken</span>
                          </>
                        ) : e.skippedAt != null ? (
                          <>
                            <Icon name="close" size="sm" />
                            <span className="fx-visually-hidden">, skipped</span>
                          </>
                        ) : null}
                      </Button>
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
