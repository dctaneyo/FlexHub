import { DEFAULT_RULES, type PlannedEntry, type Rules, stableUuid, uuidv7 } from '@flexhub/shared'
import { openEngine } from '../sync/runtime'
import { dayIdFor } from '../team/actions'
import { toStored } from '../team/centers'
import type { Member } from '../team/roster'
import { type EntryRow, entriesFor, plannedAt, type SpikeRow } from './model'
import { planDay } from './plan'

async function engine() {
  const e = await openEngine()
  if (!e) throw new Error('This browser cannot store data on the device.')
  return e
}

async function ensureDay(date: string): Promise<string> {
  const e = await engine()
  const dayId = await dayIdFor(date)
  if (!(await e.row('days', dayId))) await e.update('days', dayId, { date, deletedAt: null })
  return dayId
}

// Rebuilds run one after another. Two at once, such as two quick changes in a row, would each plan
// from the same starting point and both add the same breaks and meals.
let building: Promise<unknown> = Promise.resolve()
/** Plans the day again. Locked entries stay put; everything else is placed afresh around them. */
export function buildDay(args: Parameters<typeof runBuild>[0]): ReturnType<typeof runBuild> {
  const run = building.then(() => runBuild(args))
  building = run.catch(() => undefined)
  return run
}
async function runBuild(args: {
  date: string
  members: readonly Member[]
  entries: readonly EntryRow[]
  spikes: readonly SpikeRow[]
  rules?: Rules
  now?: number
}): Promise<{ created: number; moved: number; removed: number; problems: number }> {
  const e = await engine()
  const dayId = await ensureDay(args.date)
  // What is on the day right now, not what a screen last drew: a rebuild that planned from a stale
  // list would add a second break or meal for anyone it thought had none.
  const entries = entriesFor(dayId, await e.rows('scheduleEntries'))
  const { diff, result } = planDay({
    date: args.date,
    members: args.members,
    entries,
    spikes: args.spikes,
    rules: args.rules,
    now: args.now ?? Date.now(),
  })
  // One step for the whole day, so the screens redraw once rather than after every entry.
  await e.writeMany([
    ...diff.create.map((p) => ({
      table: 'scheduleEntries' as const,
      id: uuidv7(),
      fields: entryFields(dayId, p),
    })),
    ...diff.update.map((u) => ({
      table: 'scheduleEntries' as const,
      id: u.id,
      fields: { startMin: u.startMin, reason: u.reason },
    })),
    ...diff.remove.map((id) => ({
      table: 'scheduleEntries' as const,
      id,
      fields: {},
      remove: true,
    })),
  ])
  return {
    created: diff.create.length,
    moved: diff.update.length,
    removed: diff.remove.length,
    problems: result.problems.length,
  }
}

/**
 * A meal for someone who needs one and has none on the schedule. It is made only when someone sends
 * them or says it was taken, never on its own, and if one is already there that one is used, so
 * two taps or two devices cannot make two.
 */
export async function addMeal(args: {
  date: string
  shiftId: string
  /** Where it sits on the day, in minutes. */
  startMin: number
  /** When they went, and when they were back if that is already over. */
  takenAt: number
  returnedAt?: number | null
}): Promise<string> {
  const e = await engine()
  const dayId = await ensureDay(args.date)
  const there = (await e.rows('scheduleEntries')).find(
    (r) =>
      r.fields.dayId === dayId && r.fields.dayTmId === args.shiftId && r.fields.kind === 'meal',
  )
  const id = there?.id ?? (await stableUuid(`meal:${args.shiftId}`))
  await e.update('scheduleEntries', id, {
    ...(there
      ? {}
      : {
          dayId,
          dayTmId: args.shiftId,
          kind: 'meal',
          startMin: args.startMin,
          lengthMin: DEFAULT_RULES.meal.length,
          locked: true,
          reason: null,
          deletedAt: null,
        }),
    takenAt: args.takenAt,
    returnedAt: args.returnedAt ?? null,
  })
  return id
}
/** Marks a break or meal as started now. Rebuilding then leaves it where it happened. */
export async function markTaken(id: string, now = Date.now()): Promise<void> {
  await (await engine()).update('scheduleEntries', id, { takenAt: now })
}
export async function markNotTaken(id: string): Promise<void> {
  await (await engine()).update('scheduleEntries', id, { takenAt: null, returnedAt: null })
}
/**
 * A break or meal that already happened: taken at its planned time and over, so they never show
 * as away, even if it is only a few minutes past the planned time now.
 */
export async function markTakenEarlier(
  entry: { id: string; startMin: number; lengthMin: number },
  at: number,
  now = Date.now(),
): Promise<void> {
  const took = Math.min(at, now)
  await (await engine()).update('scheduleEntries', entry.id, {
    takenAt: took,
    returnedAt: Math.min(now, took + entry.lengthMin * 60_000),
    // A break that was cleared as missed, then found to have happened, is no longer missed.
    skippedAt: null,
  })
}
/** Not taken today: it stops showing as due. Undo with markNotSkipped. */
export async function markSkipped(id: string, now = Date.now()): Promise<void> {
  await (await engine()).update('scheduleEntries', id, { skippedAt: now })
}
export async function markNotSkipped(id: string): Promise<void> {
  await (await engine()).update('scheduleEntries', id, { skippedAt: null })
}
/** They are back from a break or meal; until this, they count as away for its planned length. */
export async function markReturned(id: string, now = Date.now()): Promise<void> {
  await (await engine()).update('scheduleEntries', id, { returnedAt: now })
}
export async function markNotReturned(id: string): Promise<void> {
  await (await engine()).update('scheduleEntries', id, { returnedAt: null })
}

const entryFields = (dayId: string, p: PlannedEntry) => ({
  dayId,
  dayTmId: p.shiftId,
  kind: p.kind,
  startMin: p.startMin,
  lengthMin: p.lengthMin,
  locked: p.locked,
  reason: p.reason,
  deletedAt: null,
})

/** A manual change stays where you put it: it is locked, so rebuilding never moves it. */
export async function saveEntry(args: {
  date: string
  id?: string
  shiftId: string
  kind: 'break' | 'meal'
  startMin: number
  lengthMin: number
  locked: boolean
}): Promise<void> {
  const e = await engine()
  const dayId = await ensureDay(args.date)
  const fields = { startMin: args.startMin, locked: args.locked, reason: null }
  if (args.id) await e.update('scheduleEntries', args.id, fields)
  else
    await e.update('scheduleEntries', uuidv7(), {
      ...fields,
      dayId,
      dayTmId: args.shiftId,
      kind: args.kind,
      lengthMin: args.lengthMin,
      deletedAt: null,
    })
}

export async function removeEntry(id: string): Promise<void> {
  await (await engine()).remove('scheduleEntries', id)
}
export async function restoreEntry(id: string): Promise<void> {
  await (await engine()).update('scheduleEntries', id, { deletedAt: null })
}

export async function saveSpike(args: {
  date: string
  id?: string
  startMin: number
  delta: number
}): Promise<void> {
  const e = await engine()
  const dayId = await ensureDay(args.date)
  await e.update('spikes', args.id ?? uuidv7(), {
    startMin: args.startMin,
    delta: args.delta,
    ...(args.id ? {} : { dayId, deletedAt: null }),
  })
}
/** Which warnings on the day's schedule are to be ignored, kept with the day so every device agrees. */
export async function setIgnoredWarnings(date: string, value: string | null): Promise<void> {
  const e = await engine()
  const dayId = await ensureDay(date)
  await e.update('days', dayId, { ignoredWarnings: value })
}
/** The typed-in forecast numbers for the day, shown on the plan. */
export async function saveForecast(args: {
  date: string
  opu: string
  sfs: string
}): Promise<void> {
  const e = await engine()
  const dayId = await ensureDay(args.date)
  await e.update('days', dayId, {
    forecastOpu: args.opu || null,
    forecastSfs: args.sfs || null,
  })
}

export async function removeSpike(id: string): Promise<void> {
  await (await engine()).remove('spikes', id)
}
/**
 * Saves a break or meal after it was changed by hand: where it sits, whether it is kept on a
 * rebuild, and whether it counts as started. One that is marked taken after its time has passed
 * already happened, so it must not show them as away.
 */
export async function saveEntryEdit(args: {
  date: string
  entry?: EntryRow
  shiftId: string
  kind: 'break' | 'meal'
  startMin: number
  locked: boolean
  taken: boolean
  /** Minutes into the day now, or null when this is not today. */
  minutesNow: number | null
}): Promise<void> {
  const { entry } = args
  if (entry && args.taken !== (entry.takenAt != null)) {
    const over = args.minutesNow !== null && args.minutesNow - entry.startMin >= entry.lengthMin
    if (args.taken) await markTaken(entry.id, over ? plannedAt(args.date, entry) : Date.now())
    else await markNotTaken(entry.id)
  }
  await saveEntry({
    date: args.date,
    id: entry?.id,
    shiftId: args.shiftId,
    kind: args.kind,
    startMin: args.startMin,
    lengthMin: args.kind === 'break' ? 15 : 30,
    locked: args.locked,
  })
}
/**
 * Changes someone's hours and moves their untaken break and meal to fit, in one step, leaving
 * everyone else's alone. The arrival and leave times are set along with the grid hours, so what the
 * sheet showed is what is saved. Moving them into or out of Fulfillment adds or removes their break
 * and meal the same way. Returns how to put it all back.
 */
export async function changeShift(args: {
  date: string
  member: Member
  members: readonly Member[]
  startMin: number
  endMin: number
  /** When they actually arrived and leave, if that differs from the grid. Null for as scheduled. */
  arrivedMin: number | null
  leftMin: number | null
  /** The work center they work in today. Null is Fulfillment. */
  workCenter: string | null
  spikes: readonly SpikeRow[]
  rules?: Rules
  now?: number
}): Promise<{ undo: () => Promise<void> }> {
  const run = building.then(async () => {
    const e = await engine()
    const dayId = await ensureDay(args.date)
    const before = {
      startMin: args.member.startMin,
      endMin: args.member.endMin,
      arrivedMin: args.member.arrivedMin,
      leftMin: args.member.leftMin,
      workCenter: toStored(args.member.workCenter),
    }
    const workCenter = toStored(args.workCenter)
    await e.update('dayTms', args.member.id, {
      startMin: args.startMin,
      endMin: args.endMin,
      arrivedMin: args.arrivedMin,
      leftMin: args.leftMin,
      workCenter,
    })
    const changed = {
      ...args.member,
      startMin: args.startMin,
      endMin: args.endMin,
      arrivedMin: args.arrivedMin,
      leftMin: args.leftMin,
      workCenter,
    }
    const members = args.members.map((m) => (m.id === args.member.id ? changed : m))
    const entries = entriesFor(dayId, await e.rows('scheduleEntries'))
    const { diff } = planDay({
      date: args.date,
      members,
      entries,
      spikes: args.spikes,
      rules: args.rules,
      now: args.now ?? Date.now(),
      only: args.member.id,
    })
    const was = new Map(entries.map((x) => [x.id, x]))
    const made: string[] = []
    for (const p of diff.create) {
      const id = uuidv7()
      made.push(id)
      await e.update('scheduleEntries', id, entryFields(dayId, p))
    }
    for (const u of diff.update)
      await e.update('scheduleEntries', u.id, { startMin: u.startMin, reason: u.reason })
    for (const id of diff.remove) await e.remove('scheduleEntries', id)
    const undo = async () => {
      await e.update('dayTms', args.member.id, before)
      for (const id of made) await e.remove('scheduleEntries', id)
      for (const u of diff.update) {
        const old = was.get(u.id)
        if (old)
          await e.update('scheduleEntries', u.id, { startMin: old.startMin, reason: old.reason })
      }
      for (const id of diff.remove) await e.update('scheduleEntries', id, { deletedAt: null })
    }
    return { undo }
  })
  building = run.catch(() => undefined)
  return run
}
