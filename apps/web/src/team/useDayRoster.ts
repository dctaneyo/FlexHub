import { useEffect, useMemo, useState } from 'react'
import { useFirstSync } from '../sync/runtime'
import { useDayRows, useRows } from '../sync/useRows'
import { dayIdFor } from './actions'
import { toStored } from './centers'
import type { KnownPerson } from './import/plan'
import { type Member, rosterFor } from './roster'
import { useSelectedDay } from './selectedDay'

/** The selected day and everyone working it, kept current as this or another device edits. */
export function useDayRoster() {
  const [date, setDate] = useSelectedDay()
  const [dayId, setDayId] = useState<string | null>(null)
  const people = useRows('people')
  const shifts = useDayRows('dayTms', dayId)

  useEffect(() => {
    let current = true
    void dayIdFor(date).then((id) => current && setDayId(id))
    return () => {
      current = false
    }
  }, [date])

  const members: Member[] = useMemo(
    () => rosterFor(dayId, people.rows, shifts.rows),
    [dayId, people.rows, shifts.rows],
  )
  const known = useMemo(
    () =>
      people.rows.map((p) => ({
        id: p.id,
        gridName: String(p.fields.gridName ?? ''),
        preferredName: (p.fields.preferredName as string | null) ?? null,
        employeeId: (p.fields.employeeId as string | null) ?? null,
        homeCenter: toStored((p.fields.homeCenter as string | null) ?? null),
      })),
    [people.rows],
  )
  const first = useFirstSync()
  // On a new device the day looks empty until the server's copy arrives, so it is not ready until
  // then: the screen says it is loading instead of saying there is nobody.
  const ready =
    people.ready && shifts.ready && dayId !== null && !(first.loading && members.length === 0)
  return {
    date,
    setDate,
    dayId,
    members,
    known: known satisfies KnownPerson[],
    ready,
    /** Still getting the first copy from the server, and how far along. */
    firstSync: first,
  }
}
