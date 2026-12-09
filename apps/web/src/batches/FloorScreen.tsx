import { type RefObject, useEffect, useMemo, useState } from 'react'
import { Button } from '../design/Button'
import { todayIso } from '../design/date'
import { Icon } from '../design/Icon'
import { Menu, type MenuItem, MenuPopover } from '../design/Menu'
import { Sheet } from '../design/Sheet'
import { Text } from '../design/Text'
import { useToast } from '../design/Toast'
import { formatTime } from '../design/time'
import {
  addMeal,
  markNotReturned,
  markNotTaken,
  markReturned,
  markTaken,
  markTakenEarlier,
  removeEntry,
} from '../schedule/actions'
import { useCarriedCrew } from '../schedule/carried'
import { entriesFor, needs as needsOf, plannedAt } from '../schedule/model'
import { useSettings } from '../settings/useSettings'
import { EmptyState } from '../shell/EmptyState'
import { useRouter } from '../shell/router'
import { useLayout } from '../shell/useLayout'
import { useRows } from '../sync/useRows'
import { quickUpdate, saveMember } from '../team/actions'
import { type QuickAction, type QuickPatch, quickActions } from '../team/quick'
import { type Member, working } from '../team/roster'
import { useDayRoster } from '../team/useDayRoster'
import { useQuickRun } from '../team/useQuickRun'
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
import { ComplianceLine } from './ComplianceLine'
import { BatchSummary, NeedsList, type SelectedActions, SelectedPanel } from './FloorInspector'
import { FloorStats } from './FloorStats'
import { bandOf, type FloorInfo, floorInfo } from './floor'
import { GridView, type RunningInfo } from './GridView'
import { useFadingHint } from './hint'
import { LimitsProvider } from './limits'
import { buildLog } from './log'
import { type NeedItem, needsYou } from './needs'
import { QuickAddSheet } from './QuickAddSheet'
import { QUICK_SHIFT_MIN, sameName } from './quickAdd'
import { tileView } from './tileView'
import {
  type Batch,
  batchesFor,
  elapsedMs,
  formatElapsed,
  limitsFromMinutes,
  minutesIntoDay,
  onDuty,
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

/**
 * The floor: everyone on shift at a glance. Tap a name to start a batch, send them on a break or
 * meal, or mark them back. Tap a running timer to stop it.
 */
export function FloorScreen() {
  const { settings } = useSettings()
  const limits = useMemo(
    () => limitsFromMinutes(settings.timer.watchMin, settings.timer.overMin),
    [settings.timer.watchMin, settings.timer.overMin],
  )
  const { navigate } = useRouter()
  const { toast } = useToast()
  const { date, dayId, members: dayMembers, known, ready } = useDayRoster()
  const runQuick = useQuickRun(date, dayId, dayMembers)
  // Someone from the night before who is still here: on this day's floor until they leave.
  const carried = useCarriedCrew(date)
  const members = useMemo(() => [...carried.members, ...dayMembers], [carried.members, dayMembers])
  const carriedIds = useMemo(() => new Set(carried.members.map((m) => m.id)), [carried.members])
  const [adding, setAdding] = useState(false)
  const [showOthers, setShowOthers] = useState(false)
  const [logOpen, setLogOpen] = useState(false)
  const [showHint, hintUsed] = useFadingHint('flexhub.floorHint', 6)
  const layout = useLayout()
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [needsOpen, setNeedsOpen] = useState(false)
  const [menu, setMenu] = useState<{
    member: Member
    anchor: RefObject<HTMLButtonElement | null>
    page: 'main' | 'more'
  } | null>(null)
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
  const isToday = date === todayIso()
  const minutesNow = isToday ? minutesIntoDay(date, now) : null
  const dutyMode = minutesNow !== null
  const nowOnShift = dutyMode ? idle.filter((m) => onDuty(working(m), minutesNow)) : idle
  // The grid keeps everyone in roster order, so a tile never moves when a timer starts or stops.
  const runningById = new Map<string, RunningInfo & { batchId: string }>(
    running.map((r) => [
      r.member.id,
      { member: r.member, ids: r.ids, startedAt: r.batch.startedAt, ms: r.ms, batchId: r.batch.id },
    ]),
  )
  const placed = crew.filter((m) => runningById.has(m.id) || nowOnShift.includes(m))
  const bandFor = (m: Member) => bandOf(m, minutesNow, runningById.has(m.id))
  // Going home within the hour sit apart, soonest first, and so do those coming in within the hour.
  // Everyone else keeps their place, so a tile does not move for no reason.
  const leaving = placed
    .filter((m) => bandFor(m) === 'leaving')
    .sort((a, b) => working(a).endMin - working(b).endMin)
  const onFloor = placed.filter((m) => bandFor(m) !== 'leaving')
  const arriving = dutyMode
    ? idle
        .filter((m) => !placed.includes(m) && bandFor(m) === 'arriving')
        .sort((a, b) => working(a).startMin - working(b).startMin)
    : []
  const others = dutyMode ? idle.filter((m) => !placed.includes(m) && !arriving.includes(m)) : []
  const startingMinute = Math.floor((minutesNow ?? 6 * 60) / 15) * 15
  const log = buildLog(crew, byMember, now, limits)
  const entries = useMemo(
    () => [...carried.entries, ...entriesFor(dayId, entryRows.rows)],
    [carried.entries, dayId, entryRows.rows],
  )
  const infoById = new Map<string, FloorInfo>(
    crew.map((m) => [m.id, floorInfo(m, entries, minutesNow, now, settings.rules)]),
  )
  // Whether anyone has a break or meal yet, so a day with no schedule says so once instead of
  // offering to add one to everybody.
  const built = entries.some((e) => crew.some((m) => m.id === e.shiftId))
  const views = new Map(
    crew.map((m) => {
      const info = infoById.get(m.id) as FloorInfo
      return [m.id, tileView(m, info, minutesNow, settings.rules, built)] as const
    }),
  )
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
      members: dayMembers,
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
  // Where everyone is right now: out on a break, out on a meal, and the rest of those on shift.
  const outOf = (kind: 'break' | 'meal') =>
    crew.filter((m) => infoById.get(m.id)?.away?.kind === kind).length
  const onBreakNow = outOf('break')
  const onMealNow = outOf('meal')
  const onFloorNow = crew.filter(
    (m) =>
      (runningById.has(m.id) || (minutesNow !== null && onDuty(working(m), minutesNow))) &&
      !infoById.get(m.id)?.away,
  ).length
  // Who is about to be out of meal compliance, earliest 6 hour mark first.
  const atRisk = crew
    .flatMap((m) => {
      const c = infoById.get(m.id)?.compliance
      return c ? [{ name: m.name, markMin: c.markMin }] : []
    })
    .sort((a, b) => a.markMin - b.markMin || a.name.localeCompare(b.name))
  const kindWord = (kind: 'break' | 'meal') => (kind === 'break' ? 'Break' : 'Meal')
  // A paid break taken and one skipped come to the same thing, so there is one way to say it.
  const doneLabel = (e: { kind: 'break' | 'meal' }, when: string) =>
    e.kind === 'break' ? `Break${when} done` : `Meal${when} already taken`
  /** Sends someone on their break or meal, or records one that already happened, with Undo. */
  const sendOut = (
    member: Member,
    entry: { id: string; kind: 'break' | 'meal'; startMin: number; lengthMin: number },
    at: number,
    already = false,
  ) => {
    void (already ? markTakenEarlier(entry, at) : markTaken(entry.id, at))
    toast({
      message: `${member.name} ${entry.kind} taken`,
      duration: 3000,
      actionLabel: 'Undo',
      onAction: () => void markNotTaken(entry.id),
    })
  }
  const bringBack = (member: Member, entry: { id: string; kind: 'break' | 'meal' }) => {
    void markReturned(entry.id)
    toast({
      message: `${member.name} is back from ${entry.kind}`,
      duration: 3000,
      actionLabel: 'Undo',
      onAction: () => void markNotReturned(entry.id),
    })
  }
  /** A meal for someone who needs one and has none on the schedule: made when it is sent or said to have happened. */
  const mealNow = async (member: Member, already: boolean) => {
    const at = Date.now()
    const startMin = Math.round((minutesIntoDay(date, at) ?? 0) / 15) * 15
    const id = await addMeal({
      date,
      shiftId: member.id,
      startMin,
      takenAt: at,
      returnedAt: already ? at : null,
    })
    toast({
      message: already ? `${member.name} meal recorded` : `${member.name} meal taken`,
      duration: 3000,
      actionLabel: 'Undo',
      onAction: () => void removeEntry(id),
    })
  }
  /** Whether they need a meal by now and have none on the schedule at all. */
  const noMealFor = (m: Member) => {
    if (!isToday || minutesNow === null) return false
    const hours = working(m)
    return (
      needsOf(m, settings.rules).meal &&
      !(infoById.get(m.id)?.entries ?? []).some((e) => e.kind === 'meal') &&
      minutesNow >= hours.startMin + settings.rules.meal.earliest &&
      minutesNow < hours.endMin
    )
  }
  /**
   * The same one-tap changes for someone from the night before. Their shift is stored on that
   * day, so a time set here is moved back into it, and the schedule is left as it is.
   */
  const runCarried = async (m: Member, action: QuickAction) => {
    const toStored = (p: QuickPatch): QuickPatch => ({
      ...p,
      ...(p.arrivedMin != null ? { arrivedMin: p.arrivedMin + 1440 } : {}),
      ...(p.leftMin != null ? { leftMin: p.leftMin + 1440 } : {}),
    })
    const before = Object.fromEntries(
      Object.keys(action.patch).map((k) => [k, m[k as keyof Member]]),
    ) as QuickPatch
    await quickUpdate(m.id, toStored(action.patch))
    toast({
      message: action.message,
      actionLabel: 'Undo',
      onAction: () => void quickUpdate(m.id, toStored(before)),
    })
  }
  /** One-tap changes to a person's day. The time is read when you tap, not when the screen was drawn. */
  const quickFor = (m: Member, id: 'early-out' | 'call-out') => {
    const action = quickActions(m, isToday ? minutesIntoDay(date, Date.now()) : null).find(
      (a) => a.id === id,
    )
    if (!action) return null
    return carriedIds.has(m.id) ? () => void runCarried(m, action) : () => void runQuick(m, action)
  }
  /** What the menu offers for the tapped name: the two likeliest things, then the rest. */
  const menuItems = (): MenuItem[] => {
    if (!menu) return []
    const m = menu.member
    const info = infoById.get(m.id)
    const next = isToday ? (info?.next ?? null) : null
    const out = isToday ? (info?.away ?? null) : null
    // When their break or meal is due, or a meal is within 15 minutes, that is what they need.
    const due =
      info?.line?.kind === 'due' || (info?.mealAlert === 'urgent' && next?.kind === 'meal')
    const quick = (id: 'early-out' | 'call-out') => quickFor(m, id)
    // What the first page already offers, so the second page does not repeat it.
    const surfaced = new Set([
      ...(info?.missed ?? []).map((e) => e.id),
      ...(due && next ? [next.id] : []),
    ])
    if (menu.page === 'more') {
      const earlyOut = quick('early-out')
      const callOut = quick('call-out')
      const rest = isToday && next && !surfaced.has(next.id) ? [next] : []
      const clash = (kind: 'break' | 'meal') => rest.filter((e) => e.kind === kind).length > 1
      const when = (e: (typeof rest)[number]) => (clash(e.kind) ? ` ${formatTime(e.startMin)}` : '')
      return [
        ...(earlyOut ? [{ label: 'Early Out', onSelect: earlyOut }] : []),
        ...(callOut ? [{ label: 'Called out', destructive: true, onSelect: callOut }] : []),
        ...rest.map((e) => ({
          label: doneLabel(e, when(e)),
          onSelect: () => sendOut(m, e, plannedAt(date, e), true),
        })),
        { label: 'Back', keepOpen: true, onSelect: () => setMenu({ ...menu, page: 'main' }) },
      ]
    }
    // Start timer is always first, so it is always in the same place under the thumb. After it
    // comes what this person needs now, most urgent first: a break or meal that is due gets its
    // button and "already taken" (it may have happened and not been marked), and one planned an
    // hour ago and never marked asks the same. Everything else waits behind More.
    const missed = isToday ? (info?.missed ?? []) : []
    const urgent = [...(due && next ? [next] : []), ...missed]
    const kinds = (kind: 'break' | 'meal') => urgent.filter((e) => e.kind === kind).length
    const at = (e: (typeof urgent)[number]) =>
      kinds(e.kind) > 1 ? ` ${formatTime(e.startMin)}` : ''
    const needs: MenuItem[] = []
    if (out) needs.push({ label: `Back from ${out.kind}`, onSelect: () => bringBack(m, out) })
    else {
      // Send comes first, and a meal before a break. A meal planned long ago and never taken still
      // gets its Send button: it is the one that matters most.
      const sends = [
        ...(due && next ? [next] : []),
        ...missed.filter((x) => x.kind === 'meal'),
      ].sort((a, b) => Number(b.kind === 'meal') - Number(a.kind === 'meal'))
      for (const e of sends)
        needs.push({
          label: `Send ${kindWord(e.kind)}${at(e)}`,
          onSelect: () => sendOut(m, e, Date.now()),
        })
      for (const e of [...urgent].sort(
        (a, b) => Number(b.kind === 'meal') - Number(a.kind === 'meal'),
      ))
        needs.push({
          label: doneLabel(e, at(e)),
          onSelect: () => sendOut(m, e, plannedAt(date, e), true),
        })
      // Someone who needs a meal and has none on the schedule: it is made when it is sent.
      if (noMealFor(m)) {
        needs.unshift({ label: 'Send Meal', onSelect: () => void mealNow(m, false) })
        needs.push({ label: 'Meal already taken', onSelect: () => void mealNow(m, true) })
      }
    }
    // The most urgent thing is the one in the accent color. With nothing urgent, Start timer is.
    const first = needs[0]
    if (first) first.primary = true
    return [
      { label: 'Start timer', primary: !first, onSelect: () => void start(m) },
      ...needs,
      // Coming up but not due: still one tap, after the urgent things.
      ...(!out && next && !due
        ? [{ label: `Send ${kindWord(next.kind)}`, onSelect: () => sendOut(m, next, Date.now()) }]
        : []),
      { label: 'More…', keepOpen: true, onSelect: () => setMenu({ ...menu, page: 'more' }) },
    ]
  }
  /** Their day at a glance: each break and meal with its time, and when the shift ends. */
  const facts = (member: Member) => {
    const info = infoById.get(member.id)
    if (!info) return null
    return (
      <div role="group" aria-label={`${member.name}'s day`} className="fx-menu__facts">
        {info.entries.map((e) => {
          // A tick means done, whether it was taken or skipped: a paid break comes to the same.
          const done = e.takenAt !== null || (e.kind === 'break' && e.skippedAt != null)
          return (
            <span key={e.id} className="fx-menu__fact" data-done={done}>
              <span className="fx-menu__fact-label">{kindWord(e.kind)}</span>
              <span className="fx-menu__fact-time">
                {formatTime(e.startMin)}
                {done ? <Icon name="check" size="sm" /> : null}
                {done ? <span className="fx-visually-hidden">done</span> : null}
              </span>
            </span>
          )
        })}
        <span className="fx-menu__fact">
          <span className="fx-menu__fact-label">Shift ends</span>
          <span className="fx-menu__fact-time">{formatTime(info.endMin)}</span>
        </span>
      </div>
    )
  }
  // On a bigger screen a tap picks a person and the panel does the rest; the menu is for phones.
  const selected = crew.find((m) => m.id === selectedId) ?? null
  const select =
    layout === 'phone'
      ? undefined
      : {
          selectedId: selected?.id ?? null,
          onSelect: (m: Member) => setSelectedId((cur) => (cur === m.id ? null : m.id)),
        }
  const needs = needsYou({
    members: crew,
    info: infoById,
    timers: new Map(running.map((r) => [r.member.id, r.ms])),
    limits,
    nowMs: now,
  })
  const act = (item: NeedItem) => {
    const r = runningById.get(item.member.id)
    if (item.action === 'stop') {
      if (r) void stop(item.member, r.ids, r.ms)
    } else if (item.action === 'back') {
      if (item.entry) bringBack(item.member, item.entry)
    } else if (item.entry) sendOut(item.member, item.entry, Date.now())
    else if (item.action === 'send-meal') void mealNow(item.member, false)
  }
  const actionsFor = (m: Member): SelectedActions => {
    const r = runningById.get(m.id)
    return {
      start: () => void start(m),
      stop: () => {
        if (r) void stop(m, r.ids, r.ms)
      },
      send: (e) => sendOut(m, e, Date.now()),
      already: (e) => sendOut(m, e, plannedAt(date, e), true),
      addMeal: noMealFor(m) ? (already) => void mealNow(m, already) : null,
      back: (e) => bringBack(m, e),
      earlyOut: isToday ? quickFor(m, 'early-out') : null,
      calledOut: quickFor(m, 'call-out'),
      earlier: () => {
        if (r) void shiftStart(r.batchId, r.startedAt, -60_000)
      },
      later: () => {
        if (r) void shiftStart(r.batchId, r.startedAt, 60_000)
      },
      discard: () => {
        if (r) discard(r)
      },
    }
  }
  const selectedInfo = selected ? infoById.get(selected.id) : undefined
  const selectedPanel =
    selected && selectedInfo ? (
      <SelectedPanel
        member={selected}
        info={selectedInfo}
        timerMs={runningById.get(selected.id)?.ms ?? null}
        today={isToday}
        actions={actionsFor(selected)}
        compact={layout === 'tablet'}
      />
    ) : null
  return (
    <LimitsProvider value={limits}>
      <div className="fx-team fx-batches fx-floor" data-layout={layout}>
        {!ready ? null : crew.length === 0 ? (
          <EmptyState
            icon="batches"
            title="Nobody on the floor yet"
            message="Once today's team is added, tap a name to start timing their batch."
            action={{ label: 'Go to Team', onClick: () => navigate('/team') }}
          />
        ) : (
          <>
            <div className="fx-floor__main">
              {layout === 'tablet' && needs.length > 0 ? (
                <button type="button" className="fx-needsbar" onClick={() => setNeedsOpen(true)}>
                  <strong>Needs you: {needs.length}</strong>
                  <span>
                    {needs
                      .slice(0, 3)
                      .map((n) => n.member.name)
                      .join(', ')}
                    {needs.length > 3 ? ` and ${needs.length - 3} more` : ''}
                  </span>
                  <span className="fx-needsbar__go">Show</span>
                </button>
              ) : null}
              {isToday ? <ComplianceLine items={atRisk} /> : null}
              <div className="fx-batches__top">
                {isToday ? (
                  <FloorStats onFloor={onFloorNow} onBreak={onBreakNow} onMeal={onMealNow} />
                ) : (
                  <span className="fx-batches__top-spacer" />
                )}
                <Button variant="quiet" onClick={() => setLogOpen(true)}>
                  Log
                </Button>
                <Menu
                  label="Floor options"
                  items={[{ label: 'Add TM', icon: 'plus', onSelect: () => setAdding(true) }]}
                />
              </div>
              <GridView
                leaving={leaving}
                onFloor={onFloor}
                arriving={arriving}
                others={others}
                running={runningById}
                info={infoById}
                views={views}
                showOthers={showOthers}
                onToggleOthers={() => setShowOthers((open) => !open)}
                showHint={showHint}
                select={select}
                onOpen={(member, anchor) => {
                  hintUsed()
                  setMenu({ member, anchor: { current: anchor }, page: 'main' })
                }}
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
              {layout === 'tablet' && selectedPanel ? (
                <div className="fx-floor__sheet">{selectedPanel}</div>
              ) : null}
            </div>
            {layout === 'wide' ? (
              <aside className="fx-floor__panel" aria-label="Floor details">
                <NeedsList items={needs} onAct={act} onSelect={(m) => setSelectedId(m.id)} />
                {selectedPanel ?? (
                  <Text tone="graphite">
                    Select a person to see their day and what can be done.
                  </Text>
                )}
                <BatchSummary
                  log={log}
                  running={running.length}
                  onOpenLog={() => setLogOpen(true)}
                />
              </aside>
            ) : null}
          </>
        )}
        <Sheet
          open={needsOpen && layout === 'tablet'}
          title="Needs you"
          onClose={() => setNeedsOpen(false)}
        >
          <NeedsList
            items={needs}
            onAct={(item) => {
              act(item)
            }}
            onSelect={(m) => {
              setSelectedId(m.id)
              setNeedsOpen(false)
            }}
          />
        </Sheet>
        {menu ? (
          <MenuPopover
            // A new list is a new menu, so it is placed again and focus goes to its first item.
            key={`${menu.member.id}-${menu.page}`}
            label={`Actions for ${menu.member.name}`}
            items={menuItems()}
            header={facts(menu.member)}
            anchor={menu.anchor}
            onClose={() => setMenu(null)}
          />
        ) : null}
        <Sheet open={logOpen} title="Log" onClose={() => setLogOpen(false)}>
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
        </Sheet>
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
