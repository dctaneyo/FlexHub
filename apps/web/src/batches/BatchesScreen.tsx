import { useEffect, useMemo, useState } from 'react'
import { Button } from '../design/Button'
import { Menu } from '../design/Menu'
import { Rule } from '../design/Rule'
import { Tag } from '../design/Tag'
import { Text } from '../design/Text'
import { useToast } from '../design/Toast'
import { formatTime } from '../design/time'
import { EmptyState } from '../shell/EmptyState'
import { useRouter } from '../shell/router'
import { useRows } from '../sync/useRows'
import { saveMember } from '../team/actions'
import { DayBar } from '../team/DayBar'
import { MemberSheet } from '../team/MemberSheet'
import type { Member } from '../team/roster'
import { useDayRoster } from '../team/useDayRoster'
import {
  discardBatch,
  restoreBatch,
  resumeBatches,
  shiftStart,
  startBatch,
  stopBatches,
} from './actions'
import {
  type Batch,
  batchesFor,
  elapsedMs,
  formatElapsed,
  minutesIntoDay,
  onDuty,
  statusOf,
  summaryFor,
  type TimerStatus,
} from './timer'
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

const STATUS_WORD: Record<TimerStatus, string | null> = {
  ok: null,
  watch: 'Check',
  over: 'Over 30',
}

/** Who is on a batch and for how long. Tap Start when someone begins, Stop when they finish. */
export function BatchesScreen() {
  const { navigate } = useRouter()
  const { toast } = useToast()
  const { date, setDate, dayId, members, known, ready } = useDayRoster()
  const [adding, setAdding] = useState(false)
  const [showOthers, setShowOthers] = useState(false)
  const rows = useRows('batchEvents')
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

  const running = crew
    .filter((m) => runningOf(m).length > 0)
    .map((m) => {
      const mine = runningOf(m)
      const oldest = mine.reduce((a, b) => (a.startedAt <= b.startedAt ? a : b))
      return { member: m, ids: mine.map((b) => b.id), batch: oldest, ms: elapsedMs(oldest, now) }
    })
    .sort((a, b) => b.ms - a.ms)
  const idle = crew.filter((m) => runningOf(m).length === 0)

  // Today, the people on shift now come first and the rest are one tap away. On any other day
  // "on shift now" means nothing, so everyone is listed together.
  const minutesNow = minutesIntoDay(date, now)
  const dutyMode = minutesNow !== null
  const nowOnShift = dutyMode ? idle.filter((m) => onDuty(m, minutesNow)) : idle
  const others = dutyMode ? idle.filter((m) => !onDuty(m, minutesNow)) : []
  const startingMinute = Math.floor((minutesNow ?? 6 * 60) / 15) * 15
  const onDayIds = useMemo(() => new Set(members.map((m) => m.personId)), [members])

  const stop = async (member: Member, ids: string[], ms: number) => {
    await stopBatches(ids)
    toast({
      message: `Stopped ${member.name} at ${formatElapsed(ms)}`,
      actionLabel: 'Undo',
      onAction: () => void resumeBatches(ids),
    })
  }

  return (
    <div className="fx-team fx-batches">
      <DayBar date={date} onChange={setDate} />
      {!ready ? null : crew.length === 0 ? (
        <EmptyState
          icon="batches"
          title="No timers yet"
          message="Once today's team is added, tap a name to start timing their batch."
          action={{ label: 'Go to Team', onClick: () => navigate('/team') }}
        />
      ) : (
        <>
          <section className="fx-batches__section" aria-labelledby="running-h">
            <Text as="h2" variant="title3" id="running-h">
              {running.length === 0 ? 'Nobody is timing a batch' : `${running.length} timing`}
            </Text>
            <ul className="fx-batches__list">
              {running.map(({ member, ids, batch, ms }) => {
                const status = statusOf(ms)
                return (
                  <li key={member.id} className="fx-batches__row" data-status={status}>
                    <div className="fx-batches__who">
                      <Text as="strong" variant="lead">
                        {member.name}
                      </Text>
                      {STATUS_WORD[status] ? (
                        <Tag tone={status === 'over' ? 'over' : 'watch'}>{STATUS_WORD[status]}</Tag>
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
                {dutyMode ? 'Nobody else is on shift right now.' : 'Everyone is timing a batch.'}
              </Text>
            ) : (
              <IdleList members={nowOnShift} byMember={byMember} date={date} />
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
              <IdleList members={others} byMember={byMember} date={date} />
            ) : null}
          </section>
        </>
      )}

      {adding ? (
        <MemberSheet
          member={null}
          people={known}
          onDay={onDayIds}
          initialStart={dutyMode ? startingMinute : undefined}
          onClose={() => setAdding(false)}
          onRemove={() => {}}
          onSave={(form, personId) => {
            setAdding(false)
            void saveMember({ date, form, personId, knownPeople: known }).then(() =>
              toast({ message: `Added ${form.gridName.trim()} to the day` }),
            )
          }}
        />
      ) : null}
    </div>
  )
}

function IdleList({
  members,
  byMember,
  date,
}: {
  members: readonly Member[]
  byMember: ReadonlyMap<string, Batch[]>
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
                {formatTime(m.startMin)} to {formatTime(m.endMin)}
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
