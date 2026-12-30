import { displayName, splitName } from '@flexhub/shared'
import { useMemo } from 'react'
import { minutesIntoDay, onDuty } from '../batches/timer'
import { todayIso } from '../design/date'
import { isOwned } from '../team/centers'
import { working } from '../team/roster'
import { useDayRoster } from '../team/useDayRoster'
import type { Candidate } from './detect'

/**
 * Everyone a note can be about, in the order their chips show: ours who are on shift now, then
 * the rest of ours today. With no team on the day, everyone known counts as ours.
 */
export function useCandidates(): Candidate[] {
  const { date, members, known } = useDayRoster()
  return useMemo(() => {
    const now = date === todayIso() ? minutesIntoDay(date, Date.now()) : null
    const onDay = new Map<string, { tier: 0 | 1; rank: number }>()
    for (const m of members) {
      const ours = isOwned(m.workCenter) || m.helping === true
      const rank = m.callOut ? 2 : now !== null && onDuty(working(m), now) ? 0 : 1
      const was = onDay.get(m.personId)
      // Someone with two shifts counts by the closer one.
      if (!was || (ours && was.tier === 1) || rank < was.rank)
        onDay.set(m.personId, {
          tier: ours || was?.tier === 0 ? 0 : 1,
          rank: Math.min(rank, was?.rank ?? rank),
        })
    }
    // Names are told apart within today's team, as everywhere else: a namesake who is not here
    // does not add an initial.
    const today = known.filter((p) => onDay.has(p.id))
    return known
      .map((p) => {
        const day = onDay.get(p.id)
        const { first, last } = splitName(p.gridName)
        return {
          id: p.id,
          label: displayName(p, day ? today : known),
          names: [p.preferredName ?? '', first].filter(Boolean),
          last,
          tier: day ? day.tier : onDay.size === 0 ? 0 : 2,
          rank: day?.rank ?? 3,
        } as Candidate & { rank: number }
      })
      .sort((a, b) => a.tier - b.tier || a.rank - b.rank || a.label.localeCompare(b.label))
  }, [date, members, known])
}
