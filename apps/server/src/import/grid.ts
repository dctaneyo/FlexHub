import type { ImportResult, ImportRow } from '@flexhub/shared'

/**
 * Reading the daily grid. A vision model turns photos into rows of text; everything after that is
 * ordinary code that checks the rows, because a model can misread a digit and the printed hours
 * on every row give a free way to catch it.
 */

/** What the model returns for one row, exactly as printed on the grid. */
export interface RawRow {
  /** The nearest bold heading above the row in its column, such as FULFILLMENT. */
  group: string
  /** "Last, First", as printed (the grid shortens long names). */
  name: string
  /** The 4 digits in parentheses. */
  employeeId: string
  /** Badges printed beside the time: TL, SE, ODTM, m, T. */
  badges: string[]
  /** As printed: 6a, 630a, 1015a, 12p. */
  start: string
  end: string
  /** The number in parentheses after the time, such as 7.50. Null if it could not be read. */
  hours: number | null
}
export interface RawGrid {
  /** The date in the page address (date=YYYY-MM-DD) if it is visible, else null. */
  gridDate: string | null
  /** The numbers printed in the dark department headers, such as Fulfillment 67. */
  headerCounts: Array<{ group: string; count: number }>
  rows: RawRow[]
}

/** "6a" is 360, "1015a" is 615, "12p" is 720, "12a" is 0. Null when it is not a time. */
export function parseGridTime(text: string): number | null {
  const match = /^(\d{1,2})(\d{2})?\s*([ap])$/i.exec(text.trim())
  if (!match) return null
  const hour = Number(match[1])
  const minute = match[2] ? Number(match[2]) : 0
  if (hour < 1 || hour > 12 || minute > 59) return null
  const pm = match[3]?.toLowerCase() === 'p'
  return ((hour % 12) + (pm ? 12 : 0)) * 60 + minute
}

/** Paid hours the grid prints: the shift length, less a 30 minute meal on shifts of 6 hours or more. */
export function paidHours(startMin: number, endMin: number): number {
  const elapsed = (endMin - startMin) / 60
  return elapsed >= 6 ? elapsed - 0.5 : elapsed
}

const clean = (text: string) => text.trim().replace(/\s+/g, ' ').replace(/\s+,/g, ',')

/** Checks and tidies what the model read. Never throws: bad rows become rows with warnings. */
export function normalizeGrid(grids: readonly RawGrid[]): ImportResult {
  const notes: string[] = []
  const rows = new Map<string, ImportRow>()
  const dates = new Set(grids.map((g) => g.gridDate).filter((d): d is string => !!d))
  if (dates.size > 1)
    notes.push(`The photos show different dates: ${[...dates].sort().join(', ')}.`)

  for (const raw of grids.flatMap((g) => g.rows)) {
    const warnings: string[] = []
    const startMin = parseGridTime(raw.start)
    let endMin = parseGridTime(raw.end)
    if (startMin === null) warnings.push(`Could not read the start time "${raw.start}".`)
    if (endMin === null) warnings.push(`Could not read the end time "${raw.end}".`)
    // A shift that ends at or before its start crosses midnight: 5p-12a, 9p-2a, 10p-6a.
    if (startMin !== null && endMin !== null && endMin <= startMin) endMin += 1440
    const id = raw.employeeId.trim()
    if (!/^\d{4}$/.test(id)) warnings.push(`The employee ID "${raw.employeeId}" is not 4 digits.`)
    if (startMin !== null && endMin !== null) {
      if (startMin % 15 !== 0 || endMin % 15 !== 0)
        warnings.push('A time is not on a quarter hour.')
      if (raw.hours === null) warnings.push('The printed hours could not be read.')
      else if (Math.abs(paidHours(startMin, endMin) - raw.hours) > 0.001)
        warnings.push(
          `The times give ${paidHours(startMin, endMin).toFixed(2)} paid hours but the grid shows ${raw.hours.toFixed(2)}.`,
        )
    }
    const badges = [...new Set(raw.badges.map((b) => b.trim()).filter(Boolean))]
    const row: ImportRow = {
      group: clean(raw.group),
      gridName: clean(raw.name),
      employeeId: id,
      badges,
      isTl: badges.some((b) => b.toUpperCase() === 'TL'),
      startMin: startMin ?? 0,
      endMin: endMin ?? 0,
      warnings,
    }
    // The same person in two overlapping photos is one row. Keep the copy that checks out.
    const key = `${row.group.toLowerCase()}|${id}|${row.startMin}|${row.endMin}`
    const seen = rows.get(key)
    if (!seen || seen.warnings.length > row.warnings.length) rows.set(key, row)
  }

  const result = [...rows.values()]
  for (const { group, count } of grids.flatMap((g) => g.headerCounts)) {
    const found = result.filter((r) => r.group.toLowerCase() === group.toLowerCase()).length
    if (found !== count)
      notes.push(`The grid says ${group} has ${count} team members but ${found} were read.`)
  }
  return { gridDate: [...dates][0] ?? null, rows: result, notes: [...new Set(notes)] }
}
