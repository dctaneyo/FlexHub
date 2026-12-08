import { useEffect, useMemo, useState } from 'react'
import { addDays } from '../design/date'
import { useRows } from '../sync/useRows'
import { dayIdFor } from '../team/actions'
import { rosterFor } from '../team/roster'
import { entriesFor } from './model'
import { type Carried, type CarriedCrew, carriedCrew, carriedOver } from './span'

/** The day before: who worked it and their breaks and meals, kept current. */
function usePreviousDay(date: string) {
  const [dayId, setDayId] = useState<string | null>(null)
  const people = useRows('people')
  const shifts = useRows('dayTms')
  const entryRows = useRows('scheduleEntries')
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
/** Anyone from the day before who is still working after midnight on this day. */
export function useCarriedOver(date: string): Carried[] {
  const prev = usePreviousDay(date)
  return useMemo(() => carriedOver(prev.members, prev.entries), [prev])
}
/** The same people as part of this day's crew, with their times moved into it. */
export function useCarriedCrew(date: string): CarriedCrew {
  const prev = usePreviousDay(date)
  return useMemo(() => carriedCrew(prev.members, prev.entries), [prev])
}
