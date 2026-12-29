import { formatTime } from '../design/time'
import { leafName } from './centers'

/**
 * A stretch of time a Fulfillment team member spent off batches: on a task such as Freight or RTS,
 * or helping another work center. Times are milliseconds since 1970; no end means they are there
 * now. What they were doing is kept in `center`, the name it was first stored under.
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

/** The tasks offered until the list is changed in Settings. */
export const DEFAULT_TASKS: readonly string[] = ['Freight', 'Space Management', 'RTS']
export const MAX_SHORT_LENGTH = 12
/** What fits on a tile's sash: the short name set in Settings, else the name inside its parent. */
export const shortName = (name: string, shortNames: Readonly<Record<string, string>>): string =>
  shortNames[name] || leafName(name)
/** Adds a task to the list, or says why not. The same name in other letters is the same task. */
export function addTask(
  list: readonly string[],
  input: string,
): { list: string[] } | { error: string } {
  const name = input.trim().replace(/\s+/g, ' ')
  if (name === '') return { error: 'Enter a name.' }
  if (name.length > 80) return { error: 'That name is too long.' }
  if (list.some((t) => t.toLowerCase() === name.toLowerCase()))
    return { error: 'That one is already on the list.' }
  if (list.length >= 40) return { error: 'The list is full.' }
  return { list: [...list, name] }
}
/** "Freight 10:15a–12:00p", or "Freight since 10:15a" while they are still on it. */
export function stintText(s: SupportStint): string {
  const name = leafName(s.center)
  return s.to === null
    ? `${name} since ${clock(s.from)}`
    : `${name} ${clock(s.from)}–${clock(s.to)}`
}
