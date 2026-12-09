import { useEffect, useMemo, useRef, useState } from 'react'
import { minutesIntoDay } from '../batches/timer'
import { todayIso } from '../design/date'
import { addOwedMeal, markSkipped } from '../schedule/actions'
import { mealsToAdd, missedBreaksToClear } from '../schedule/autoMissed'
import { entriesFor } from '../schedule/model'
import { useRows } from '../sync/useRows'
import { dayIdFor } from '../team/actions'
import { rosterFor } from '../team/roster'
import { useClock } from '../useClock'
/**
 * Keeps today's missed breaks from lingering as questions: when someone's break is long past and
 * their meal is within the hour, it is marked missed with no one asked. It runs wherever the app
 * is open, whichever screen is showing. It also adds a meal for anyone who owes one and has none,
 * so the meal alerts never depend on the schedule having been built.
 */
export function useAutoMissed(): void {
  const now = useClock(30_000)
  const today = todayIso()
  const [dayId, setDayId] = useState<string | null>(null)
  const people = useRows('people')
  const shifts = useRows('dayTms')
  const entryRows = useRows('scheduleEntries')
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
    for (const { member, startMin } of mealsToAdd(members, entries, nowMin)) {
      const key = `meal:${member.id}`
      if (done.current.has(key)) continue
      done.current.add(key)
      void addOwedMeal(today, member.id, startMin)
    }
  }, [dayId, loaded, members, entries, now, today])
}
