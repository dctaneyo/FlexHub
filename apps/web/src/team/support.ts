import { formatTime } from '../design/time'
import { leafName } from './centers'

/**
 * A stretch of time a Fulfillment team member spent supporting another work center. Times are
 * milliseconds since 1970; no end means they are there now.
 */
export interface SupportStint {
  center: string
  from: number
  to: number | null
}

/** What is stored, read safely: anything that is not a stint is dropped. */
export function parseSupport(value: unknown): SupportStint[] {
  if (!Array.isArray(value)) return []
  return value.filter(
    (v): v is SupportStint =>
      typeof v === 'object' &&
      v !== null &&
      typeof v.center === 'string' &&
      v.center !== '' &&
      typeof v.from === 'number' &&
      (v.to === null || typeof v.to === 'number'),
  )
}

/** The work center they are supporting right now, or null when they are with Fulfillment. */
export function supportingNow(stints: readonly SupportStint[]): string | null {
  const last = stints[stints.length - 1]
  return last && last.to === null ? last.center : null
}

/** The open stint ended at the given time; everything else is left as it is. */
export function endSupport(stints: readonly SupportStint[], at: number): SupportStint[] {
  return stints.map((s) => (s.to === null ? { ...s, to: Math.max(at, s.from) } : s))
}

/** Off to support a center from the given time. Supporting somewhere else first ends there. */
export function startSupport(
  stints: readonly SupportStint[],
  center: string,
  at: number,
): SupportStint[] {
  return [...endSupport(stints, at), { center, from: at, to: null }]
}

const clock = (ms: number) => {
  const d = new Date(ms)
  return formatTime(d.getHours() * 60 + d.getMinutes())
}

/** "Grocery 10:15a–12:00p", or "Grocery since 10:15a" while they are still there. */
export function stintText(s: SupportStint): string {
  const name = leafName(s.center)
  return s.to === null
    ? `${name} since ${clock(s.from)}`
    : `${name} ${clock(s.from)}–${clock(s.to)}`
}
