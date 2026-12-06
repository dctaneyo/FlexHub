/** Calendar dates as `YYYY-MM-DD` text, with no time zone involved. */

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const WEEKDAYS_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const MONTHS_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
]
const MONTHS_LONG = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]

export interface YMD {
  y: number
  m: number
  d: number
}

export const daysInMonth = (y: number, m: number): number =>
  new Date(Date.UTC(y, m, 0)).getUTCDate()

export const weekday = (y: number, m: number, d: number): number =>
  new Date(Date.UTC(y, m - 1, d)).getUTCDay()

const pad = (n: number, width = 2) => String(n).padStart(width, '0')

const toIso = ({ y, m, d }: YMD): string => `${pad(y, 4)}-${pad(m)}-${pad(d)}`

export function parseIso(text: string): YMD | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text)
  if (!match) return null
  const [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])] as [
    number,
    number,
    number,
  ]
  if (m < 1 || m > 12 || d < 1 || d > daysInMonth(y, m)) return null
  return { y, m, d }
}

function fromUtc(ms: number): string {
  const date = new Date(ms)
  return toIso({ y: date.getUTCFullYear(), m: date.getUTCMonth() + 1, d: date.getUTCDate() })
}

export function addDays(iso: string, days: number): string {
  const ymd = parseIso(iso)
  if (!ymd) throw new Error(`Invalid date: ${iso}`)
  return fromUtc(Date.UTC(ymd.y, ymd.m - 1, ymd.d + days))
}

export function addMonths(iso: string, months: number): string {
  const ymd = parseIso(iso)
  if (!ymd) throw new Error(`Invalid date: ${iso}`)
  const index = ymd.y * 12 + (ymd.m - 1) + months
  const y = Math.floor(index / 12)
  const m = (index % 12) + 1
  return toIso({ y, m, d: Math.min(ymd.d, daysInMonth(y, m)) })
}

export const compareIso = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0)

/** For people: Mon, Nov 30. */
export function formatLong(iso: string): string {
  const ymd = parseIso(iso)
  if (!ymd) return iso
  return `${WEEKDAYS[weekday(ymd.y, ymd.m, ymd.d)]}, ${MONTHS_SHORT[ymd.m - 1]} ${ymd.d}`
}

/** For screen readers: Monday, November 30. */
export function formatAria(iso: string): string {
  const ymd = parseIso(iso)
  if (!ymd) return iso
  return `${WEEKDAYS_LONG[weekday(ymd.y, ymd.m, ymd.d)]}, ${MONTHS_LONG[ymd.m - 1]} ${ymd.d}`
}

export const formatMonth = (y: number, m: number): string => `${MONTHS_LONG[m - 1]} ${y}`

/** Today on this device's clock. */
export const todayIso = (now: Date = new Date()): string =>
  toIso({ y: now.getFullYear(), m: now.getMonth() + 1, d: now.getDate() })

export interface DayCell {
  iso: string
  inMonth: boolean
}

/** Six weeks, Sunday first, padded with the neighbouring months. */
export function monthGrid(y: number, m: number): DayCell[][] {
  const first = toIso({ y, m, d: 1 })
  const start = addDays(first, -weekday(y, m, 1))
  const weeks: DayCell[][] = []
  for (let w = 0; w < 6; w++) {
    const week: DayCell[] = []
    for (let d = 0; d < 7; d++) {
      const iso = addDays(start, w * 7 + d)
      week.push({ iso, inMonth: parseIso(iso)?.m === m })
    }
    weeks.push(week)
  }
  return weeks
}

export const WEEKDAY_LABELS = WEEKDAYS
