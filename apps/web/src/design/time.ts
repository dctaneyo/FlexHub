/**
 * Time of day as minutes from midnight of the schedule date. Values may pass 1440 for shifts
 * that run past midnight. Everything the scheduler places lands on a quarter-hour.
 */
export const QUARTER = 15
const DAY = 1440

export const snapToQuarter = (minutes: number): number => Math.round(minutes / QUARTER) * QUARTER

export const clampTime = (minutes: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, minutes))

function parts(minutes: number) {
  const wrapped = ((minutes % DAY) + DAY) % DAY
  const hours24 = Math.floor(wrapped / 60)
  return { hours24, hours12: hours24 % 12 || 12, mins: wrapped % 60, pm: hours24 >= 12 }
}

/** The short grid style: 10:15a, 12:00p, 9:30p. */
export function formatTime(minutes: number): string {
  const { hours12, mins, pm } = parts(minutes)
  return `${hours12}:${String(mins).padStart(2, '0')}${pm ? 'p' : 'a'}`
}

/** The shortest clock time: 6a, 2:30p. For where space is tight and the minutes are usually zero. */
export function formatShort(minutes: number): string {
  const { hours12, mins, pm } = parts(minutes)
  return `${hours12}${mins === 0 ? '' : `:${String(mins).padStart(2, '0')}`}${pm ? 'p' : 'a'}`
}
/** A shift as a short range: 6a–2:30p. */
export const formatRange = (from: number, to: number): string =>
  `${formatShort(from)}–${formatShort(to)}`
/** An hour tick label: 11a, 12p, 1p. */
export function formatHourShort(minutes: number): string {
  const { hours12, pm } = parts(minutes)
  return `${hours12}${pm ? 'p' : 'a'}`
}

/** A spoken form for screen readers: 10:15 AM, or 12:15 AM, next day. */
export function formatTimeLong(minutes: number): string {
  const { hours12, mins, pm } = parts(minutes)
  const text = `${hours12}:${String(mins).padStart(2, '0')} ${pm ? 'PM' : 'AM'}`
  return minutes >= DAY ? `${text}, next day` : text
}

/** Scroll distance (px) to the quarter-hour tick for `minutes`, measured from `start`. */
export const scrollForTime = (minutes: number, quarterPx: number, start: number): number =>
  ((minutes - start) / QUARTER) * quarterPx

/** The quarter-hour under the center mark after scrolling `scroll` px from `start`. */
export function timeFromScroll(scroll: number, quarterPx: number, start: number): number {
  const ticks = Math.max(0, Math.round(scroll / quarterPx))
  return start + ticks * QUARTER
}
