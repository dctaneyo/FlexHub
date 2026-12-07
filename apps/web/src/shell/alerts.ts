import { useEffect, useMemo, useState } from 'react'
import { batchesFor, limitsFromMinutes } from '../batches/timer'
import { todayIso } from '../design/date'
import { entriesFor } from '../schedule/model'
import { useSettings } from '../settings/useSettings'
import { useRows } from '../sync/useRows'
import { dayIdFor } from '../team/actions'
import { rosterFor } from '../team/roster'
import { useClock } from '../useClock'
import { countAlerts, NO_ALERTS, type TabAlerts } from './alertCount'

/** The counts for today's tab badges, whichever day or screen is showing. */
export function useTabAlerts(): TabAlerts {
  const now = useClock(5000)
  const today = todayIso()
  const [dayId, setDayId] = useState<string | null>(null)
  const people = useRows('people')
  const shifts = useRows('dayTms')
  const entryRows = useRows('scheduleEntries')
  const batchRows = useRows('batchEvents')
  const { settings } = useSettings()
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
  const batches = useMemo(() => batchesFor(dayId, batchRows.rows), [dayId, batchRows.rows])
  const limits = useMemo(
    () => limitsFromMinutes(settings.timer.watchMin, settings.timer.overMin),
    [settings.timer.watchMin, settings.timer.overMin],
  )
  return useMemo(
    () =>
      dayId
        ? countAlerts({ members, entries, batches, now, today, rules: settings.rules, limits })
        : NO_ALERTS,
    [dayId, members, entries, batches, now, today, settings.rules, limits],
  )
}
