import { useEffect, useMemo, useState } from 'react'
import { addDays } from '../design/date'
import { useDayRows, useRows } from '../sync/useRows'
import { dayIdFor } from '../team/actions'
import { rosterFor } from '../team/roster'
import { entriesFor } from './model'
import { type Carried, type CarriedCrew, carriedCrew, carriedForSchedule } from './span'

/** The day before: who worked it and their breaks and meals, kept current. */
function usePreviousDay(date: string) {
  const [dayId, setDayId] = useState<string | null>(null)
  const people = useRows('people')
  const shifts = useDayRows('dayTms', dayId)
  const entryRows = useDayRows('scheduleEntries', dayId)
  useEffect(() => {
    let current = true
    void dayIdFor(addDays(date, -1)).then((id) => current && setDayId(id))
    return () => {
      current = false
    }
  }, [date])
  return useMemo(
    () => ({
      members: rosterFor(dayId, people.rows, shifts.rows),
      entries: entriesFor(dayId, entryRows.rows),
    }),
    [dayId, people.rows, shifts.rows, entryRows.rows],
  )
}
/**
 * Anyone of Fulfillment's from the day before who is still working after midnight on this day. The
 * schedule is Fulfillment's, so other work centers' overnight people are left off it, as they are
 * off the day's own timeline.
 */
export function useCarriedOver(date: string): Carried[] {
  const prev = usePreviousDay(date)
  return useMemo(() => carriedForSchedule(prev.members, prev.entries), [prev])
}
/** The same people as part of this day's crew, with their times moved into it. */
export function useCarriedCrew(date: string): CarriedCrew {
  const prev = usePreviousDay(date)
  return useMemo(() => carriedCrew(prev.members, prev.entries), [prev])
}
