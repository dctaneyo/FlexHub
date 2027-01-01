import { stableUuid } from '@flexhub/shared'
import { useEffect, useMemo, useRef, useState } from 'react'
import { minutesIntoDay } from '../batches/timer'
import { todayIso } from '../design/date'
import { markSkipped, removeEntry } from '../schedule/actions'
import { missedBreaksToClear, ownedExtras, shiftsWithTwoMeals } from '../schedule/autoMissed'
import { entriesFor } from '../schedule/model'
import { useDayRows, useRows } from '../sync/useRows'
import { dayIdFor } from '../team/actions'
import { rosterFor } from '../team/roster'
import { useClock } from '../useClock'
/**
 * Keeps today's missed breaks from lingering as questions: when someone's break is long past and
 * their meal is within the hour, it is marked missed with no one asked. It runs wherever the app
 * is open, whichever screen is showing.
 */
export function useAutoMissed(): void {
  const now = useClock(30_000)
  const today = todayIso()
  const [dayId, setDayId] = useState<string | null>(null)
  const people = useRows('people')
  const shifts = useDayRows('dayTms', dayId)
  const entryRows = useDayRows('scheduleEntries', dayId)
  const done = useRef(new Set<string>())
  useEffect(() => {
    let current = true
    void dayIdFor(today).then((id) => current && setDayId(id))
    return () => {
      current = false
    }
  }, [today])
  const members = useMemo(
    () => rosterFor(dayId, people.rows, shifts.rows),
    [dayId, people.rows, shifts.rows],
  )
  const entries = useMemo(() => entriesFor(dayId, entryRows.rows), [dayId, entryRows.rows])
  // Nothing is decided until everything has been read: with the breaks and meals not yet loaded,
  // everyone looks as if they have none.
  const loaded = people.ready && shifts.ready && entryRows.ready
  useEffect(() => {
    if (!dayId || !loaded) return
    const nowMin = minutesIntoDay(today, now)
    if (nowMin === null) return
    for (const entry of missedBreaksToClear(members, entries, nowMin)) {
      // Once per break per session, so a slow sync cannot write it twice.
      if (done.current.has(entry.id)) continue
      done.current.add(entry.id)
      void markSkipped(entry.id)
    }
    // An earlier version added a meal on its own for anyone it thought had none, and some people
    // ended up with two. Those added ones are recognized by their id and taken away when the person
    // has another meal. Nothing here adds a meal any more.
    const twice = shiftsWithTwoMeals(entries)
    const fresh = [...twice.keys()].filter((id) => !done.current.has(`owed:${id}`))
    if (fresh.length > 0) {
      for (const id of fresh) done.current.add(`owed:${id}`)
      void Promise.all(
        fresh.map(async (id) => [id, await stableUuid(`owed-meal:${id}`)] as const),
      ).then((pairs) => {
        const ids = new Map(pairs)
        for (const id of ownedExtras(entries, (shiftId) => ids.get(shiftId))) void removeEntry(id)
      })
    }
  }, [dayId, loaded, members, entries, now, today])
}
