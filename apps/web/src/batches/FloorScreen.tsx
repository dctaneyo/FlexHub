import { useEffect, useMemo, useState } from 'react'
import { Button } from '../design/Button'
import { ChoicePill } from '../design/ChoicePill'
import { todayIso } from '../design/date'
import { buzz } from '../design/haptics'
import { Menu } from '../design/Menu'
import { Sheet } from '../design/Sheet'
import { Text } from '../design/Text'
import { useToast } from '../design/Toast'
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
import { entriesFor, needs as needsOf, plannedAt, spikesFor } from '../schedule/model'
import { saveTasks } from '../settings/actions'
import { useSettings } from '../settings/useSettings'
import { EmptyState } from '../shell/EmptyState'
import { Loading } from '../shell/Loading'
import { useRouter } from '../shell/router'
import { useLayout } from '../shell/useLayout'
import { useDayRows } from '../sync/useRows'
import { useWrite } from '../sync/useWrite'
import { quickUpdate, saveMember, setHelping, setSupport } from '../team/actions'
import { type Center, isOwned, toStored } from '../team/centers'
import { type QuickAction, type QuickPatch, quickActions } from '../team/quick'
import { type Member, working } from '../team/roster'
import { endSupport, removeStint, startSupport, supportingNow } from '../team/support'
import { useDayRoster } from '../team/useDayRoster'
import { useQuickRun } from '../team/useQuickRun'
import { useShiftEdits } from '../team/useShiftEdits'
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
import { useBigText } from './bigText'
import { NeedsList, type SelectedActions, SelectedPanel } from './FloorInspector'
import { FloorStats } from './FloorStats'
import { bandOf, type FloorInfo, floorInfo } from './floor'
import { GridView, type RunningInfo } from './GridView'
import { HelperSheet } from './HelperSheet'
import { useFadingHint } from './hint'
import { LimitsProvider } from './limits'
import { buildLog } from './log'
import { type NeedItem, needsYou } from './needs'
import { OffBatchesLog } from './OffBatchesLog'
import { OffBatchesSheet } from './OffBatchesSheet'
import { QuickAddSheet } from './QuickAddSheet'
import { QUICK_SHIFT_MIN, sameName } from './quickAdd'
import { spanOf } from './ShiftStrip'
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
  const write = useWrite()
  const { date, dayId, members: dayMembers, known, ready, firstSync } = useDayRoster()
  const runQuick = useQuickRun(date, dayId, dayMembers)
  // Someone from the night before who is still here: on this day's floor until they leave.
  const carried = useCarriedCrew(date)
  const members = useMemo(() => [...carried.members, ...dayMembers], [carried.members, dayMembers])
  const carriedIds = useMemo(() => new Set(carried.members.map((m) => m.id)), [carried.members])
  const [adding, setAdding] = useState(false)
  const [bringing, setBringing] = useState(false)
  // The team member a work center is being chosen for, to go and support it.
  const [supportFor, setSupportFor] = useState<Member | null>(null)
  const [showOthers, setShowOthers] = useState(false)
  const [logOpen, setLogOpen] = useState(false)
  const [showHint, hintUsed] = useFadingHint('flexhub.floorHint', 6)
  const [bigText, setBigText] = useBigText()
  const layout = useLayout()
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [needsOpen, setNeedsOpen] = useState(false)
  // A phone shows the picked person in a sheet; a wide screen in a panel with a tab for them.
  const [sheetId, setSheetId] = useState<string | null>(null)
  const [panelTab, setPanelTab] = useState<'needs' | 'person'>('needs')
  const rows = useDayRows('batchEvents', dayId)
  const entryRows = useDayRows('scheduleEntries', dayId)
  const spikeRows = useDayRows('spikes', dayId)
  const spikes = useMemo(() => spikesFor(dayId, spikeRows.rows), [dayId, spikeRows.rows])
  const batches = useMemo(() => batchesFor(dayId, rows.rows), [dayId, rows.rows])

  // Team leads do not run batches, and called-out team members are not here.
  const crew = members.filter((m) => !m.isTl && !m.callOut)
  // Fulfillment's own: the ones whose breaks and meals are ours, and who the counts are of.
  const ours = crew.filter((m) => isOwned(m.workCenter))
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
  // The rest of the store, imported with the grid, is not on this screen unless a timer runs for
  // them or they were brought in by hand: the Floor is Fulfillment's.
  const idle = ours.filter((m) => runningOf(m).length === 0)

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
  const placedAll = [
    ...crew.filter((m) => runningById.has(m.id) || nowOnShift.includes(m)),
    ...crew.filter(
      (m) =>
        !isOwned(m.workCenter) &&
        m.helping &&
        !runningById.has(m.id) &&
        (minutesNow === null || onDuty(working(m), minutesNow)),
    ),
  ]
  // People from other work centers who are here now are a group of their own under the tiles.
  const placed = placedAll.filter((m) => isOwned(m.workCenter))
  const helping = placedAll.filter((m) => !isOwned(m.workCenter))
  const bandFor = (m: Member) => bandOf(m, minutesNow, runningById.has(m.id))
  // Going home within the hour sit apart, soonest first, and so do those coming in within the hour.
  // Everyone else keeps their place, so a tile does not move for no reason.
  const leaving = placed
    .filter((m) => bandFor(m) === 'leaving')
    .sort((a, b) => working(a).endMin - working(b).endMin)
  const onFloor = placed.filter((m) => bandFor(m) !== 'leaving')
  const arriving = dutyMode
    ? idle
        .filter((m) => !placedAll.includes(m) && isOwned(m.workCenter) && bandFor(m) === 'arriving')
        .sort((a, b) => working(a).startMin - working(b).startMin)
    : []
  const others = dutyMode ? idle.filter((m) => !placedAll.includes(m) && !arriving.includes(m)) : []
  // Every strip on the screen covers the same stretch of the day, so their marks line up. Only the
  // people shown count, so a late shift nobody can see does not squeeze everyone's strip.
  const shown = [...leaving, ...onFloor, ...arriving, ...helping, ...(showOthers ? others : [])]
  const span = spanOf(shown.map((m) => working(m)))
  const startingMinute = Math.floor((minutesNow ?? 6 * 60) / 15) * 15
  const log = buildLog(crew, byMember, now, limits)
  const entries = useMemo(
    () => [...carried.entries, ...entriesFor(dayId, entryRows.rows)],
    [carried.entries, dayId, entryRows.rows],
  )
  const infoById = new Map<string, FloorInfo>(
    crew.map((m) => [
      m.id,
      floorInfo(m, entries, minutesNow, now, settings.rules, settings.mealWarning),
    ]),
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
    buzz()
    await stopBatches(ids)
    toast({
      message: `Stopped ${member.name} at ${formatElapsed(ms)}`,
      actionLabel: 'Undo',
      onAction: () => write(() => resumeBatches(ids)),
    })
  }

  /** A name is all that is needed: the shift starts now, and Team can change anything else. */
  const quickAdd = async (who: {
    gridName: string
    preferredName?: string
    employeeId?: string
    personId?: string
    /** Where they work today, with Fulfillment as null. */
    center: Center
    /** For someone known, where they usually work, so adding them leaves it as it is. */
    homeCenter?: Center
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
        workCenter: who.center,
        homeCenter: who.personId ? (who.homeCenter ?? null) : who.center,
        arrivedMin: null,
        leftMin: null,
      },
    })
    toast({ message: `Added ${who.gridName} to the day` })
  }
  const start = async (member: Member) => {
    buzz()
    const id = await startBatch(date, member.id)
    toast({
      message: `Started ${member.name}`,
      duration: 2500,
      actionLabel: 'Undo',
      onAction: () => write(() => discardBatch(id)),
    })
  }
  const discard = (info: RunningInfo) => {
    for (const id of info.ids) write(() => discardBatch(id))
    toast({
      message: `Discarded the timer for ${info.member.name}`,
      actionLabel: 'Undo',
      onAction: () => {
        for (const id of info.ids) write(() => restoreBatch(id))
      },
    })
  }
  // Where everyone is right now: out on a break, out on a meal, and the rest of those on shift.
  const outOf = (kind: 'break' | 'meal') =>
    ours.filter((m) => infoById.get(m.id)?.away?.kind === kind).length
  const onBreakNow = outOf('break')
  const onMealNow = outOf('meal')
  // Someone off batches is not on our floor until they are back.
  const onFloorNow = ours.filter(
    (m) =>
      (runningById.has(m.id) || (minutesNow !== null && onDuty(working(m), minutesNow))) &&
      !infoById.get(m.id)?.away &&
      !supportingNow(m.support ?? []),
  ).length
  /** Off batches from now for a task or a work center, with Undo. Anything they were on ends. */
  const goSupport = (m: Member, what: string) => {
    const before = m.support ?? []
    write(() => setSupport(m.id, startSupport(before, what, Date.now())))
    toast({
      message: `${m.name} is off batches: ${what}`,
      actionLabel: 'Undo',
      onAction: () => write(() => setSupport(m.id, before)),
    })
  }
  const backFromSupport = (m: Member) => {
    const before = m.support ?? []
    write(() => setSupport(m.id, endSupport(before, Date.now())))
    toast({
      message: `${m.name} is back on batches`,
      actionLabel: 'Undo',
      onAction: () => write(() => setSupport(m.id, before)),
    })
  }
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
      onAction: () => write(() => markNotTaken(entry.id)),
    })
  }
  const bringBack = (member: Member, entry: { id: string; kind: 'break' | 'meal' }) => {
    write(() => markReturned(entry.id))
    toast({
      message: `${member.name} is back from ${entry.kind}`,
      duration: 3000,
      actionLabel: 'Undo',
      onAction: () => write(() => markNotReturned(entry.id)),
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
      onAction: () => write(() => removeEntry(id)),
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
      onAction: () => write(() => quickUpdate(m.id, toStored(before))),
    })
  }
  /** One-tap changes to a person's day. The time is read when you tap, not when the screen was drawn. */
  const quickFor = (m: Member, id: 'early-out' | 'call-out') => {
    const action = quickActions(m, isToday ? minutesIntoDay(date, Date.now()) : null).find(
      (a) => a.id === id,
    )
    if (!action) return null
    return carriedIds.has(m.id)
      ? () => write(() => runCarried(m, action))
      : () => write(() => runQuick(m, action))
  }
  // On a wide screen a tap picks a person and the panel beside the grid does the rest. Anything
  // narrower, a phone or a tablet either way up, gets a sheet that closes once something is done.
  const selected = crew.find((m) => m.id === selectedId) ?? null
  const select =
    layout !== 'wide'
      ? undefined
      : {
          selectedId: selected?.id ?? null,
          onSelect: (m: Member) => {
            setPanelTab('person')
            setSelectedId((cur) => (cur === m.id ? null : m.id))
          },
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
      if (r) write(() => stop(item.member, r.ids, r.ms))
    } else if (item.action === 'back') {
      if (item.entry) bringBack(item.member, item.entry)
    } else if (item.entry) sendOut(item.member, item.entry, Date.now())
    else if (item.action === 'send-meal') write(() => mealNow(item.member, false))
  }
  const actionsFor = (m: Member, after?: () => void): SelectedActions => {
    const r = runningById.get(m.id)
    const base: SelectedActions = {
      start: () => write(() => start(m)),
      stop: () => {
        if (r) write(() => stop(m, r.ids, r.ms))
      },
      send: (e) => sendOut(m, e, Date.now()),
      already: (e) => sendOut(m, e, plannedAt(date, e), true),
      addMeal: noMealFor(m) ? (already) => write(() => mealNow(m, already)) : null,
      back: (e) => bringBack(m, e),
      earlyOut: isToday ? quickFor(m, 'early-out') : null,
      calledOut: quickFor(m, 'call-out'),
      earlier: () => {
        if (r) write(() => shiftStart(r.batchId, r.startedAt, -60_000))
      },
      later: () => {
        if (r) write(() => shiftStart(r.batchId, r.startedAt, 60_000))
      },
      discard: () => {
        if (r) discard(r)
      },
      stopHelping:
        !isOwned(m.workCenter) && m.helping && !r
          ? () => {
              write(() => setHelping(m.id, false))
              toast({
                message: `${m.name} is back to their work center`,
                actionLabel: 'Undo',
                onAction: () => write(() => setHelping(m.id, true)),
              })
            }
          : null,
      // Only Fulfillment's own are taken off batches, only today, and not in the middle of one.
      support: isToday && isOwned(m.workCenter) && !r ? () => setSupportFor(m) : null,
      endSupport: isToday && supportingNow(m.support ?? []) ? () => backFromSupport(m) : null,
    }
    if (!after) return base
    // In a sheet, doing something is the end of it.
    const wrap = <A extends unknown[]>(fn: (...a: A) => void) => {
      return (...a: A) => {
        fn(...a)
        after()
      }
    }
    return {
      start: wrap(base.start),
      stop: wrap(base.stop),
      send: wrap(base.send),
      already: wrap(base.already),
      addMeal: base.addMeal ? wrap(base.addMeal) : null,
      back: wrap(base.back),
      earlyOut: base.earlyOut ? wrap(base.earlyOut) : null,
      calledOut: base.calledOut ? wrap(base.calledOut) : null,
      earlier: base.earlier,
      later: base.later,
      discard: wrap(base.discard),
      stopHelping: base.stopHelping ? wrap(base.stopHelping) : null,
      support: base.support ? wrap(base.support) : null,
      endSupport: base.endSupport ? wrap(base.endSupport) : null,
    }
  }
  const edits = useShiftEdits({
    date,
    members: dayMembers,
    entries,
    spikes,
    minutesNow: isToday ? minutesIntoDay(date, now) : null,
  })
  /** Their day and what can be done for them: the same in a panel, under the grid, and in a sheet. */
  const panelFor = (m: Member, opts: { sheet?: boolean }) => {
    const info = infoById.get(m.id)
    const view = views.get(m.id)
    if (!info || !view) return null
    const mine = !carriedIds.has(m.id)
    return (
      <SelectedPanel
        key={m.id}
        member={m}
        nowMin={isToday ? minutesNow : null}
        info={info}
        view={view}
        timerMs={runningById.get(m.id)?.ms ?? null}
        today={isToday}
        actions={actionsFor(m, opts.sheet ? () => setSheetId(null) : undefined)}
        editable={mine}
        onChangeShift={() => {
          setSheetId(null)
          edits.changeShift(m)
        }}
        onChangeEntry={(kind, entry) => {
          setSheetId(null)
          edits.changeEntry(m, kind, entry)
        }}
        bare={opts.sheet}
        moreInSheet={opts.sheet}
      />
    )
  }
  const selectedPanel = selected ? panelFor(selected, {}) : null
  const sheetMember = crew.find((m) => m.id === sheetId) ?? null
  return (
    <LimitsProvider value={limits}>
      <div
        className="fx-team fx-batches fx-floor"
        data-layout={layout}
        data-big={bigText ? 'true' : undefined}
      >
        {!ready ? (
          firstSync.loading ? (
            <Loading received={firstSync.received} />
          ) : null
        ) : crew.length === 0 ? (
          <EmptyState
            icon="batches"
            title="Nobody on the floor yet"
            message="Add today's team to start."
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
              <div className="fx-batches__top">
                {isToday ? (
                  <FloorStats onFloor={onFloorNow} onBreak={onBreakNow} onMeal={onMealNow} />
                ) : (
                  <span className="fx-batches__top-spacer" />
                )}
                <Button variant="quiet" onClick={() => setLogOpen(true)}>
                  History
                </Button>
                <Menu
                  label="Floor options"
                  items={[
                    { label: 'Add TM', icon: 'plus', onSelect: () => setAdding(true) },
                    { label: 'Bring someone to the Floor', onSelect: () => setBringing(true) },
                    {
                      label: bigText ? 'Normal text' : 'Bigger text',
                      onSelect: () => setBigText(!bigText),
                    },
                  ]}
                />
              </div>
              <GridView
                leaving={leaving}
                helping={helping}
                shortNames={settings.shortNames}
                onFloor={onFloor}
                arriving={arriving}
                others={others}
                running={runningById}
                info={infoById}
                views={views}
                nowMin={isToday ? minutesNow : null}
                span={span}
                showOthers={showOthers}
                onToggleOthers={() => setShowOthers((open) => !open)}
                showHint={showHint}
                select={select}
                onOpen={(member) => {
                  hintUsed()
                  setSheetId(member.id)
                }}
                onStop={(info) => write(() => stop(info.member, info.ids, info.ms))}
                onEarlier={(info) => {
                  const r = runningById.get(info.member.id)
                  if (r) write(() => shiftStart(r.batchId, r.startedAt, -60_000))
                }}
                onLater={(info) => {
                  const r = runningById.get(info.member.id)
                  if (r) write(() => shiftStart(r.batchId, r.startedAt, 60_000))
                }}
                onDiscard={discard}
              />
            </div>
            {layout === 'wide' ? (
              <aside className="fx-floor__panel" aria-label="Floor details">
                <div role="tablist" aria-label="Floor details" className="fx-ptabs">
                  <ChoicePill index={panelTab === 'needs' ? 0 : 1} item=".fx-ptabs__tab" />
                  <button
                    type="button"
                    role="tab"
                    id="fx-tab-needs"
                    aria-selected={panelTab === 'needs'}
                    aria-controls="fx-tabpanel"
                    className="fx-ptabs__tab"
                    onClick={() => setPanelTab('needs')}
                  >
                    Needs you{needs.length > 0 ? ` ${needs.length}` : ''}
                  </button>
                  <button
                    type="button"
                    role="tab"
                    id="fx-tab-person"
                    aria-selected={panelTab === 'person'}
                    aria-controls="fx-tabpanel"
                    className="fx-ptabs__tab"
                    onClick={() => setPanelTab('person')}
                  >
                    {selected ? selected.name : 'Person'}
                  </button>
                </div>
                <div
                  role="tabpanel"
                  id="fx-tabpanel"
                  aria-labelledby={panelTab === 'needs' ? 'fx-tab-needs' : 'fx-tab-person'}
                  className="fx-floor__tabpanel"
                >
                  {panelTab === 'needs' ? (
                    <NeedsList
                      bare
                      items={needs}
                      onAct={act}
                      onSelect={(m) => {
                        setSelectedId(m.id)
                        setPanelTab('person')
                      }}
                    />
                  ) : (
                    (selectedPanel ?? <Text tone="graphite">No team member selected.</Text>)
                  )}
                </div>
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
              setNeedsOpen(false)
              setSheetId(m.id)
            }}
          />
        </Sheet>
        <Sheet
          open={sheetMember !== null && layout !== 'wide'}
          title={sheetMember?.name ?? ''}
          onClose={() => setSheetId(null)}
        >
          {sheetMember ? panelFor(sheetMember, { sheet: true }) : null}
        </Sheet>
        {edits.sheets}
        {supportFor ? (
          <OffBatchesSheet
            name={supportFor.name}
            tasks={settings.tasks}
            centers={settings.centers}
            current={supportingNow(supportFor.support ?? [])}
            onClose={() => setSupportFor(null)}
            onPick={(what, typed) => {
              const m = supportFor
              setSupportFor(null)
              // Something new is kept on the task list, so it is one tap next time.
              if (typed) void saveTasks([...settings.tasks, what])
              goSupport(m, what)
            }}
          />
        ) : null}
        {bringing ? (
          <HelperSheet
            people={dayMembers.filter(
              (m) => !isOwned(m.workCenter) && !m.helping && !m.isTl && !m.callOut,
            )}
            nowMin={isToday ? minutesNow : null}
            onClose={() => setBringing(false)}
            onPick={(m) => {
              setBringing(false)
              write(() => setHelping(m.id, true))
              toast({
                message: `${m.name} is on the Floor`,
                actionLabel: 'Undo',
                onAction: () => write(() => setHelping(m.id, false)),
              })
            }}
          />
        ) : null}
        <Sheet open={logOpen} title="History" onClose={() => setLogOpen(false)}>
          <BatchLog
            log={log}
            onSetMinutes={(entry, minutes) =>
              write(() => setBatchMinutes(entry.id, entry.startedAt, minutes))
            }
            onDelete={(entry, who) => {
              write(() => discardBatch(entry.id))
              toast({
                message: `Deleted a batch for ${who}`,
                actionLabel: 'Undo',
                onAction: () => write(() => restoreBatch(entry.id)),
              })
            }}
          />
          <OffBatchesLog
            members={crew}
            onChange={(m, next, message) => {
              const before = m.support ?? []
              write(() => setSupport(m.id, next))
              toast({
                message,
                actionLabel: 'Undo',
                onAction: () => write(() => setSupport(m.id, before)),
              })
            }}
            onDelete={(m, index) => {
              const before = m.support ?? []
              write(() => setSupport(m.id, removeStint(before, index)))
              toast({
                message: `Deleted ${m.name}'s ${before[index]?.center ?? 'time off batches'}`,
                actionLabel: 'Undo',
                onAction: () => write(() => setSupport(m.id, before)),
              })
            }}
          />
          {log.rows.length === 0 && !crew.some((m) => (m.support ?? []).length > 0) ? (
            <Text tone="graphite">Nothing logged yet.</Text>
          ) : null}
        </Sheet>
        {adding ? (
          <QuickAddSheet
            people={known}
            onDay={onDayIds}
            onClose={() => setAdding(false)}
            centers={settings.centers}
            onAddNew={(name, employeeId, center, chosen) => {
              // Someone already known by this name, with no ID yet, is that person: they get the ID.
              const same = sameName(
                name,
                known.filter((p) => !p.employeeId),
                onDayIds,
              )
              void quickAdd(
                same
                  ? {
                      gridName: same.gridName,
                      preferredName: same.preferredName ?? '',
                      employeeId,
                      personId: same.id,
                      center: chosen ? center : toStored(same.homeCenter),
                      homeCenter: toStored(same.homeCenter),
                    }
                  : { gridName: name, employeeId, center },
              )
            }}
            onAddKnown={(p, center) =>
              void quickAdd({
                gridName: p.gridName,
                preferredName: p.preferredName ?? '',
                employeeId: p.employeeId ?? '',
                personId: p.id,
                center,
                homeCenter: toStored(p.homeCenter),
              })
            }
          />
        ) : null}
      </div>
    </LimitsProvider>
  )
}
