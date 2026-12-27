import { type Rules, type Spike, spikeWindows } from '@flexhub/shared'
import { useMemo, useState } from 'react'
import { minutesIntoDay } from '../batches/timer'
import { Button } from '../design/Button'
import { todayIso } from '../design/date'
import { Icon } from '../design/Icon'
import { Menu } from '../design/Menu'
import { Rule } from '../design/Rule'
import { Segmented } from '../design/Segmented'
import { Sheet } from '../design/Sheet'
import { Text } from '../design/Text'
import { useToast } from '../design/Toast'
import { formatTime } from '../design/time'
import { buildPlan, shiftLength } from '../plan/data'
import { PlanView } from '../plan/PlanView'
import { useSettings } from '../settings/useSettings'
import { EmptyState } from '../shell/EmptyState'
import { Loading } from '../shell/Loading'
import { useRouter } from '../shell/router'
import { useLayout } from '../shell/useLayout'
import { useRows } from '../sync/useRows'
import { centerName, isOwned } from '../team/centers'
import type { Member } from '../team/roster'
import { useDayRoster } from '../team/useDayRoster'
import { useClock } from '../useClock'
import '../plan/plan.css'
import {
  buildDay,
  removeEntry,
  removeSpike,
  restoreEntry,
  saveEntry,
  saveEntryEdit,
  saveForecast,
  saveSpike,
  setIgnoredWarnings,
} from './actions'
import { useCarriedOver } from './carried'
import { awayNow } from './due'
import { EntrySheet, type EntryTarget } from './EntrySheet'
import {
  defaultStart,
  type EntryRow,
  entriesFor,
  needs,
  peaks,
  type SpikeRow,
  spikesFor,
} from './model'
import { NextView } from './NextView'
import { SpikeSheet } from './SpikeSheet'
import { timelineBounds } from './span'
import { Timeline } from './Timeline'
import { readIgnored, type ScheduleFix, scheduleWarnings, writeIgnored } from './warnings'
import './schedule.css'

type View = 'next' | 'time' | 'person' | 'plan'
const SKIPPED = {
  'other-center': 'Works in another work center',
  'team-lead': 'Team lead, no schedule needed',
  'called-out': 'Called out',
  'self-scheduled': 'Schedules their own breaks',
  'under-4-hours': 'Under 4 hours, no break',
} as const

/** The day's breaks and meals: build them, see them on a timeline or by person, adjust any of them. */
export function ScheduleScreen() {
  const { navigate } = useRouter()
  const { toast } = useToast()
  const { date, dayId, members: everyone, ready, firstSync } = useDayRoster()
  // The schedule is Fulfillment's: people from other work centers have no break or meal here.
  const members = useMemo(() => everyone.filter((m) => isOwned(m.workCenter)), [everyone])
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
  // A tablet or desktop opens on the timeline. A phone has no room for one, so today it opens on
  // what comes next, and any other day by person.
  const [view, setView] = useState<View>(roomy ? 'time' : 'next')
  const shownView: View =
    view === 'time' && !roomy
      ? 'person'
      : view === 'next' && (roomy || !isToday)
        ? roomy
          ? 'time'
          : 'person'
        : view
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
  // A long list would push the schedule off the screen, so it is one line until tapped.
  const [allWarnings, setAllWarnings] = useState(false)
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
  // Who is out on a break or meal right now, for the timeline to show in amber.
  const outNow = useMemo(
    () => new Set(isToday ? awayNow(members, shown, now).map((a) => a.entry.id) : []),
    [isToday, members, shown, now],
  )
  const entryById = useMemo(() => new Map(shown.map((e) => [e.id, e])), [shown])
  const whoFor = (f: ScheduleFix) => {
    const id =
      f.kind === 'add'
        ? f.memberId
        : (entryById.get(f.kind === 'keep' ? f.keepId : f.entryId)?.shiftId ?? '')
    return byId.get(id)?.name ?? 'them'
  }
  /** One problem put right for that person alone, with Undo where something is taken away. */
  const fixIt = (f: ScheduleFix) => {
    if (f.kind === 'add') {
      const m = byId.get(f.memberId)
      if (m) setTarget({ member: m, kind: f.entry, startMin: defaultStart(m, f.entry, rules) })
      return
    }
    if (f.kind === 'move') {
      const e = entryById.get(f.entryId)
      if (e) open(e)
      return
    }
    const gone = f.kind === 'keep' ? f.removeIds : [f.entryId]
    const first = entryById.get(gone[0] ?? '')
    for (const id of gone) void removeEntry(id)
    toast({
      message:
        f.kind === 'keep'
          ? `${whoFor(f)}'s ${first?.kind ?? 'entry'} at ${formatTime(f.startMin)} kept`
          : `${whoFor(f)}'s ${first?.kind ?? 'entry'} removed`,
      actionLabel: 'Undo',
      onAction: () => {
        for (const id of gone) void restoreEntry(id)
      },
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
        {!ready ? (
          firstSync.loading ? (
            <Loading received={firstSync.received} what="the schedule" />
          ) : null
        ) : members.length === 0 && overnightOnly ? (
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
              <>
                <Segmented
                  label="Schedule view"
                  value={shownView}
                  onChange={setView}
                  iconOnly={roomy}
                  fullWidth={!roomy}
                  options={
                    roomy
                      ? [
                          { value: 'time' as const, label: 'Timeline', icon: 'timeline' as const },
                          { value: 'person' as const, label: 'By person', icon: 'person' as const },
                          { value: 'plan' as const, label: 'Plan', icon: 'plan' as const },
                        ]
                      : [
                          ...(isToday ? [{ value: 'next' as const, label: 'Next 2 hours' }] : []),
                          { value: 'person' as const, label: 'By person' },
                          { value: 'plan' as const, label: 'Plan' },
                        ]
                  }
                />
                <div className="fx-schedule__switch">
                  <p className="fx-schedule__most">
                    <span>
                      <b>{most.breaks}</b> on break at most
                    </span>{' '}
                    <span>
                      <b>{most.meals}</b> on meal at most
                    </span>
                  </p>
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
              </>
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
            ) : visible.length > 0 && !allWarnings ? (
              // One line: how many, what they are, and the fix. The whole list is a tap away.
              <div className="fx-schedule__line" role="status">
                <button
                  type="button"
                  className="fx-schedule__line-text"
                  aria-expanded={false}
                  onClick={() => setAllWarnings(true)}
                >
                  <b>{visible.length} to look at</b>
                  {visible.map((w) => (
                    <span key={w.id}> · {w.text}</span>
                  ))}
                </button>
                <Button
                  variant="quiet"
                  disabled={busy || planned === 0}
                  onClick={() => void build()}
                >
                  Rebuild
                </Button>
              </div>
            ) : visible.length > 0 ? (
              <div className="fx-schedule__nudge" role="status">
                <ul className="fx-schedule__warnings">
                  {visible.map((w) => (
                    <li key={w.id}>
                      <span className="fx-schedule__warning-text">{w.text}</span>
                      {w.fixes.length > 0 ? (
                        <span className="fx-schedule__warning-fixes">
                          {w.fixes.map((f) => (
                            <Button
                              key={fixKey(f)}
                              variant="secondary"
                              aria-label={`${fixLabel(f)} for ${whoFor(f)}`}
                              onClick={() => fixIt(f)}
                            >
                              {fixLabel(f)}
                            </Button>
                          ))}
                        </span>
                      ) : null}
                    </li>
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
                  <Button variant="quiet" onClick={() => setAllWarnings(false)}>
                    Show less
                  </Button>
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
          ) : shownView === 'next' && minutesNow !== null && !overnightOnly ? (
            <NextView
              members={members}
              entries={shown}
              nowMin={minutesNow}
              now={now}
              onOpen={open}
            />
          ) : shownView === 'time' || overnightOnly ? (
            <Timeline
              members={members}
              entries={shown}
              carried={carried}
              date={date}
              range={timelineBounds(members, shown, carried)}
              spikes={spikeWindows(spikes as readonly Spike[], rules.spikeLength)}
              nowMin={minutesNow}
              onOpen={open}
              onMove={move}
              out={outNow}
            />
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
          {roomy && shownView === 'time' && !overnightOnly ? (
            <Text tone="graphite" variant="label" className="fx-schedule__hint">
              Click a block to edit it, or drag it to move it in 15 minute steps.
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
            void saveEntryEdit({
              date,
              entry: target.entry,
              shiftId: target.member.id,
              kind: target.kind,
              startMin,
              locked,
              taken,
              minutesNow,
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
            <p className="fx-schedule__who">
              <strong className="fx-roster__name">{m.name}</strong>{' '}
              <span className="fx-roster__shift">
                {formatTime(m.startMin)} to {formatTime(m.endMin)} (
                {shiftLength(m.startMin, m.endMin)} hrs)
              </span>
            </p>
            <div className="fx-schedule__picks">
              {need.reason ? (
                <Text variant="label" tone="graphite">
                  {need.reason === 'other-center'
                    ? `Works in ${centerName(m.workCenter)}`
                    : SKIPPED[need.reason]}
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
                          {e.takenAt !== null || e.skippedAt != null ? (
                            <>
                              <Icon name="check" size="sm" />
                              <span className="fx-visually-hidden">, done</span>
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
            </div>
          </li>
        )
      })}
    </ul>
  )
}
const fixLabel = (f: ScheduleFix): string =>
  f.kind === 'add'
    ? `Add ${f.entry}`
    : f.kind === 'keep'
      ? `Keep ${formatTime(f.startMin)}`
      : f.kind === 'move'
        ? 'Move'
        : 'Remove'
const fixKey = (f: ScheduleFix): string =>
  f.kind === 'add'
    ? `add-${f.entry}`
    : f.kind === 'keep'
      ? `keep-${f.keepId}`
      : `${f.kind}-${f.entryId}`
