import { useEffect, useMemo, useState } from 'react'
import { addDays } from '../design/date'
import { useRows } from '../sync/useRows'
import { dayIdFor } from '../team/actions'
import { rosterFor } from '../team/roster'
import { entriesFor } from './model'
import { type Carried, carriedOver } from './span'
/** Anyone from the day before who is still working after midnight on this day. */
export function useCarriedOver(date: string): Carried[] {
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
    () =>
      carriedOver(rosterFor(dayId, people.rows, shifts.rows), entriesFor(dayId, entryRows.rows)),
    [dayId, people.rows, shifts.rows, entryRows.rows],
  )
}
