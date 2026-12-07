import { useEffect, useMemo, useState } from 'react'
import { Button } from '../design/Button'
import { Menu } from '../design/Menu'
import { Rule } from '../design/Rule'
import { Segmented } from '../design/Segmented'
import { Tag } from '../design/Tag'
import { Text } from '../design/Text'
import { useToast } from '../design/Toast'
import { formatTime } from '../design/time'
import { type AwayItem, awayNow } from '../schedule/due'
import { entriesFor } from '../schedule/model'
import { useSettings } from '../settings/useSettings'
import { EmptyState } from '../shell/EmptyState'
import { useRouter } from '../shell/router'
import { useRows } from '../sync/useRows'
import { saveMember } from '../team/actions'
import { DayBar } from '../team/DayBar'
import { type Member, working } from '../team/roster'
import { useDayRoster } from '../team/useDayRoster'
import { useWakeLock } from '../useWakeLock'
import {
  discardBatch,
  restoreBatch,
  resumeBatches,
  setBatchMinutes,
  shiftStart,
  startBatch,
  stopBatches,
} from './actions'
import { BatchLog } from './BatchLog'
import { GridView, type RunningInfo } from './GridView'
import { LimitsProvider } from './limits'
import { buildLog, minuteOfDay } from './log'
import { QuickAddSheet } from './QuickAddSheet'
import { QUICK_SHIFT_MIN, sameName } from './quickAdd'
import {
  type Batch,
  batchesFor,
  elapsedMs,
  formatElapsed,
  limitsFromMinutes,
  minutesIntoDay,
  onDuty,
  statusOf,
  statusWord,
  summaryFor,
} from './timer'
import { useBatchView } from './view'
import './batches.css'

/** The current time: every second while a timer runs, and every 30 seconds otherwise. */
function useNow(running: boolean): number {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    const tick = () => setNow(Date.now())
    tick()
    const id = setInterval(tick, running ? 1000 : 30_000)
    // A phone that slept catches up the moment the app is seen again.
    document.addEventListener('visibilitychange', tick)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [running])
  return now
}

/** Who is on a batch and for how long. Tap Start when someone begins, Stop when they finish. */
export function BatchesScreen() {
  const { settings } = useSettings()
  const limits = useMemo(
    () => limitsFromMinutes(settings.timer.watchMin, settings.timer.overMin),
    [settings.timer.watchMin, settings.timer.overMin],
  )
  const { navigate } = useRouter()
  const { toast } = useToast()
  const { date, setDate, dayId, members, known, ready } = useDayRoster()
  const [adding, setAdding] = useState(false)
  const [showOthers, setShowOthers] = useState(false)
  const [view, setView] = useBatchView()
  const rows = useRows('batchEvents')
  const entryRows = useRows('scheduleEntries')
  const batches = useMemo(() => batchesFor(dayId, rows.rows), [dayId, rows.rows])

  // Team leads do not run batches, and called-out team members are not here.
  const crew = members.filter((m) => !m.isTl && !m.callOut)
  const byMember = useMemo(() => {
    const map = new Map<string, Batch[]>()
    for (const b of batches) map.set(b.shiftId, [...(map.get(b.shiftId) ?? []), b])
    return map
  }, [batches])
  const runningOf = (m: Member) => (byMember.get(m.id) ?? []).filter((b) => b.stoppedAt === null)
  const anyRunning = crew.some((m) => runningOf(m).length > 0)
  const now = useNow(anyRunning)
  // A locked phone stops showing the timers, so keep the screen on while one is running.
  useWakeLock(settings.keepAwake && anyRunning)

  const running = crew
    .filter((m) => runningOf(m).length > 0)
    .map((m) => {
      const mine = runningOf(m)
      const oldest = mine.reduce((a, b) => (a.startedAt <= b.startedAt ? a : b))
      return {
        member: m,
        ids: mine.map((b) => b.id),
        batch: oldest,
        ms: elapsedMs(oldest, now),
      }
    })
    .sort((a, b) => b.ms - a.ms)
  const idle = crew.filter((m) => runningOf(m).length === 0)

  // Today, the people on shift now come first and the rest are one tap away. On any other day
  // "on shift now" means nothing, so everyone is listed together.
  const minutesNow = minutesIntoDay(date, now)
  const dutyMode = minutesNow !== null
  const nowOnShift = dutyMode ? idle.filter((m) => onDuty(working(m), minutesNow)) : idle
  const others = dutyMode ? idle.filter((m) => !onDuty(working(m), minutesNow)) : []
  // The grid keeps everyone in roster order, so a tile never moves when a timer starts or stops.
  const runningById = new Map<string, RunningInfo & { batchId: string }>(
    running.map((r) => [
      r.member.id,
      { member: r.member, ids: r.ids, startedAt: r.batch.startedAt, ms: r.ms, batchId: r.batch.id },
    ]),
  )
  const gridTiles = crew.filter((m) => runningById.has(m.id) || nowOnShift.includes(m))
  const startingMinute = Math.floor((minutesNow ?? 6 * 60) / 15) * 15
  const log = buildLog(crew, byMember, now, limits)
  const awayByMember = useMemo(
    () =>
      new Map(awayNow(crew, entriesFor(dayId, entryRows.rows), now).map((a) => [a.member.id, a])),
    [crew, dayId, entryRows.rows, now],
  )
  const awayKind = new Map([...awayByMember].map(([id, a]) => [id, a.entry.kind]))
  const onDayIds = useMemo(() => new Set(members.map((m) => m.personId)), [members])

  const stop = async (member: Member, ids: string[], ms: number) => {
    await stopBatches(ids)
    toast({
      message: `Stopped ${member.name} at ${formatElapsed(ms)}`,
      actionLabel: 'Undo',
      onAction: () => void resumeBatches(ids),
    })
  }

  /** A name is all that is needed: the shift starts now, and Team can change anything else. */
  const quickAdd = async (who: {
    gridName: string
    preferredName?: string
    employeeId?: string
    personId?: string
  }) => {
    setAdding(false)
    await saveMember({
      date,
      personId: who.personId,
      knownPeople: known,
      members,
      form: {
        gridName: who.gridName,
        preferredName: who.preferredName ?? '',
        employeeId: who.employeeId ?? '',
        startMin: startingMinute,
        endMin: startingMinute + QUICK_SHIFT_MIN,
        badges: '',
        isTl: false,
        callOut: false,
        sfs: false,
        training: false,
        partnerId: null,
        arrivedMin: null,
        leftMin: null,
      },
    })
    toast({ message: `Added ${who.gridName} to the day` })
  }
  const start = async (member: Member) => {
    const id = await startBatch(date, member.id)
    toast({
      message: `Started ${member.name}`,
      duration: 2500,
      actionLabel: 'Undo',
      onAction: () => void discardBatch(id),
    })
  }
  const discard = (info: RunningInfo) => {
    for (const id of info.ids) void discardBatch(id)
    toast({
      message: `Discarded the timer for ${info.member.name}`,
      actionLabel: 'Undo',
      onAction: () => {
        for (const id of info.ids) void restoreBatch(id)
      },
    })
  }
  return (
    <LimitsProvider value={limits}>
      <div className="fx-team fx-batches" data-view={view}>
        <DayBar date={date} onChange={setDate} />
        {!ready ? null : crew.length === 0 ? (
          <EmptyState
            icon="batches"
            title="No timers yet"
            message="Once today's team is added, tap a name to start timing their batch."
            action={{ label: 'Go to Team', onClick: () => navigate('/team') }}
          />
        ) : (
          <div className="fx-batches__main">
            {/* The day's count is the first thing to see, with the view switch beside it. */}
            <div className="fx-batches__top">
              <Text as="h2" variant="lead" data>
                {running.length} timing, {log.finished} done
              </Text>
              <Segmented
                label="Batches view"
                value={view}
                onChange={setView}
                options={[
                  { value: 'list', label: 'List' },
                  { value: 'grid', label: 'Grid' },
                ]}
              />
            </div>
            {view === 'grid' ? (
              <GridView
                tiles={gridTiles}
                others={others}
                running={runningById}
                away={awayKind}
                showOthers={showOthers}
                onToggleOthers={() => setShowOthers((open) => !open)}
                onAdd={() => setAdding(true)}
                onStart={(m) => void start(m)}
                onStop={(info) => void stop(info.member, info.ids, info.ms)}
                onEarlier={(info) => {
                  const r = runningById.get(info.member.id)
                  if (r) void shiftStart(r.batchId, r.startedAt, -60_000)
                }}
                onLater={(info) => {
                  const r = runningById.get(info.member.id)
                  if (r) void shiftStart(r.batchId, r.startedAt, 60_000)
                }}
                onDiscard={discard}
              />
            ) : (
              <>
                <section className="fx-batches__section" aria-label="Timing now">
                  <ul className="fx-batches__list">
                    {running.map(({ member, ids, batch, ms }) => {
                      const status = statusOf(ms, limits)
                      return (
                        <li key={member.id} className="fx-batches__row" data-status={status}>
                          <div className="fx-batches__who">
                            <Text as="strong" variant="lead">
                              {member.name}
                            </Text>
                            {statusWord(status, limits) ? (
                              <Tag tone={status === 'over' ? 'over' : 'watch'}>
                                {statusWord(status, limits)}
                              </Tag>
                            ) : null}
                          </div>
                          <Text
                            as="span"
                            variant="title2"
                            data
                            role="timer"
                            className="fx-batches__clock"
                          >
                            {formatElapsed(ms)}
                          </Text>
                          <Button
                            variant="primary"
                            aria-label={`Stop timer for ${member.name}`}
                            onClick={() => void stop(member, ids, ms)}
                          >
                            Stop
                          </Button>
                          <Menu
                            label={`More for ${member.name}`}
                            items={[
                              {
                                label: 'Started a minute earlier',
                                onSelect: () => void shiftStart(batch.id, batch.startedAt, -60_000),
                              },
                              {
                                label: 'Started a minute later',
                                onSelect: () => void shiftStart(batch.id, batch.startedAt, 60_000),
                              },
                              {
                                label: 'Discard this timer',
                                destructive: true,
                                onSelect: () => {
                                  for (const id of ids) void discardBatch(id)
                                  toast({
                                    message: `Discarded the timer for ${member.name}`,
                                    actionLabel: 'Undo',
                                    onAction: () => {
                                      for (const id of ids) void restoreBatch(id)
                                    },
                                  })
                                },
                              },
                            ]}
                          />
                          <Rule className="fx-batches__rule" />
                        </li>
                      )
                    })}
                  </ul>
                </section>

                <section className="fx-batches__section" aria-labelledby="idle-h">
                  <Text as="h2" variant="title3" id="idle-h">
                    {dutyMode ? 'On shift now' : 'Not timing'}
                  </Text>
                  {nowOnShift.length === 0 ? (
                    <Text tone="graphite">
                      {dutyMode
                        ? 'Nobody else is on shift right now.'
                        : 'Everyone is timing a batch.'}
                    </Text>
                  ) : (
                    <IdleList
                      members={nowOnShift}
                      byMember={byMember}
                      away={awayByMember}
                      date={date}
                    />
                  )}
                  <div className="fx-batches__more">
                    <Button icon="plus" onClick={() => setAdding(true)}>
                      Add team member
                    </Button>
                    {others.length > 0 ? (
                      <Button variant="quiet" onClick={() => setShowOthers((open) => !open)}>
                        {showOthers ? 'Hide the others' : `Show ${others.length} not on shift now`}
                      </Button>
                    ) : null}
                  </div>
                  {showOthers && others.length > 0 ? (
                    <IdleList
                      members={others}
                      byMember={byMember}
                      away={awayByMember}
                      date={date}
                    />
                  ) : null}
                </section>
              </>
            )}
          </div>
        )}

        {ready && crew.length > 0 ? (
          <div className="fx-batches__aside">
            <BatchLog
              log={log}
              onSetMinutes={(entry, minutes) =>
                void setBatchMinutes(entry.id, entry.startedAt, minutes)
              }
              onDelete={(entry, who) => {
                void discardBatch(entry.id)
                toast({
                  message: `Deleted a batch for ${who}`,
                  actionLabel: 'Undo',
                  onAction: () => void restoreBatch(entry.id),
                })
              }}
            />
          </div>
        ) : null}

        {adding ? (
          <QuickAddSheet
            people={known}
            onDay={onDayIds}
            onClose={() => setAdding(false)}
            onAddNew={(name) => {
              // Typing the name of someone already known adds that person, not a second copy.
              const same = sameName(name, known, onDayIds)
              void quickAdd(
                same
                  ? {
                      gridName: same.gridName,
                      preferredName: same.preferredName ?? '',
                      employeeId: same.employeeId ?? '',
                      personId: same.id,
                    }
                  : { gridName: name },
              )
            }}
            onAddKnown={(p) =>
              void quickAdd({
                gridName: p.gridName,
                preferredName: p.preferredName ?? '',
                employeeId: p.employeeId ?? '',
                personId: p.id,
              })
            }
          />
        ) : null}
      </div>
    </LimitsProvider>
  )
}

function IdleList({
  members,
  byMember,
  away,
  date,
}: {
  members: readonly Member[]
  byMember: ReadonlyMap<string, Batch[]>
  away: ReadonlyMap<string, AwayItem>
  date: string
}) {
  return (
    <ul className="fx-batches__list">
      {members.map((m) => {
        const done = summaryFor(byMember.get(m.id) ?? [])
        return (
          <li key={m.id} className="fx-batches__row fx-batches__row--idle">
            <div className="fx-batches__who">
              <Text as="strong" variant="lead">
                {m.name}
              </Text>
              <Text as="span" variant="label" tone="graphite" data>
                {formatTime(working(m).startMin)} to {formatTime(working(m).endMin)}
                {away.has(m.id)
                  ? `. On ${away.get(m.id)?.entry.kind}, back by ${formatTime(minuteOfDay((away.get(m.id) as AwayItem).backBy))}`
                  : ''}
                {done.count > 0
                  ? `. ${done.count} done, last ${formatElapsed(done.lastMs ?? 0)}`
                  : ''}
              </Text>
            </div>
            <Button
              aria-label={`Start timer for ${m.name}`}
              onClick={() => void startBatch(date, m.id)}
            >
              Start
            </Button>
            <Rule className="fx-batches__rule" />
          </li>
        )
      })}
    </ul>
  )
}
