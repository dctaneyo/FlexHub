import { useMemo, useRef } from 'react'
import { useSettings } from '../settings/useSettings'
import { useDayRows } from '../sync/useRows'
import type { Member } from '../team/roster'
import { buildDay } from './actions'
import { entriesFor, spikesFor } from './model'

/**
 * Rebuilding the day's breaks and meals from a screen that is not Schedule, such as right after
 * a call-out. It always uses the roster and entries as they are at the moment it is called, not
 * as they were when the button appeared.
 */
export function useRebuild(date: string, dayId: string | null, members: readonly Member[]) {
  const entryRows = useDayRows('scheduleEntries', dayId)
  const spikeRows = useDayRows('spikes', dayId)
  const { settings } = useSettings()
  const entries = useMemo(() => entriesFor(dayId, entryRows.rows), [dayId, entryRows.rows])
  const spikes = useMemo(() => spikesFor(dayId, spikeRows.rows), [dayId, spikeRows.rows])
  const latest = useRef({ date, members, entries, spikes, rules: settings.rules })
  latest.current = { date, members, entries, spikes, rules: settings.rules }
  return {
    /** Whether there is a schedule to rebuild. */
    hasSchedule: entries.length > 0,
    /** Pass the roster as it will be after a change that has just been made, since screens lag a moment. */
    rebuild: (changed?: readonly Member[]) =>
      buildDay({ ...latest.current, members: changed ?? latest.current.members }),
  }
}
