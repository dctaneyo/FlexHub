import { formatRange } from '../design/time'
import { type GridEntry, type GridSection, shiftHours } from './model'

/** Text widths, so the layout is the same whether it is drawn in a PDF or checked in a test. */
export interface Measure {
  /** Width of the text at size 1. Widths scale with the size. */
  width: (text: string, bold: boolean) => number
}
export interface Page {
  width: number
  height: number
  margin: number
  gap: number
  /** The strip across the top, for the date and the legend. */
  header: number
}
export const LETTER_PORTRAIT: Page = { width: 612, height: 792, margin: 20, gap: 9, header: 26 }
export type Op =
  | { kind: 'center'; col: number; y: number; name: string; count: number; cont: boolean }
  | { kind: 'sub'; col: number; y: number; name: string; count: number; cont: boolean }
  | { kind: 'entry'; col: number; y: number; entry: GridEntry; stripe: boolean; trained: boolean }
export interface GridLayout {
  columns: number
  colWidth: number
  /** Height of one row, and the size of the type. The rows use the page's height; the type is as large as the width allows. */
  row: number
  font: number
  ops: Op[]
  /** Where the columns start from the top of the page, and how tall they are. */
  top: number
  bodyHeight: number
  people: number
}
export const CENTER_H = 15
export const SUB_H = 10.5
export const AFTER_CENTER = 1.5
export const AFTER_SUB = 1
export const BETWEEN = 4
const MAX_FONT = 9.5
const MIN_FONT = 4.2
const CHIP_PAD = 2.6
const CHIP_GAP = 1
/** The widest a time or hours can be, so every row lines up whatever is in it. */
const WIDEST_TIME = '12:30p–10:30p'
const WIDEST_HOURS = '10.75'

/** Lays the work centers out in columns, top to bottom then left to right. */
function flow(sections: readonly GridSection[], row: number, height: number) {
  const ops: Op[] = []
  let col = 0
  let y = 0
  const room = (h: number) => y + h <= height + 0.01
  const next = () => {
    col++
    y = 0
  }
  for (const section of sections) {
    const first = section.groups[0]
    if (!first) continue
    const need =
      CENTER_H +
      AFTER_CENTER +
      (first.sub ? SUB_H + AFTER_SUB : 0) +
      row * Math.min(3, first.entries.length)
    if (y > 0 && !room(need + BETWEEN)) next()
    else if (y > 0) y += BETWEEN
    const center = (cont: boolean) => {
      ops.push({ kind: 'center', col, y, name: section.center, count: section.count, cont })
      y += CENTER_H + AFTER_CENTER
    }
    center(false)
    for (const group of section.groups) {
      const sub = (cont: boolean) => {
        if (!group.sub) return
        ops.push({
          kind: 'sub',
          col,
          y,
          name: group.sub,
          count: group.entries.filter((e) => !e.callOut).length,
          cont,
        })
        y += SUB_H + AFTER_SUB
      }
      if (group.sub && !room(SUB_H + AFTER_SUB + row * Math.min(3, group.entries.length))) {
        next()
        center(true)
      }
      sub(false)
      for (const [i, entry] of group.entries.entries()) {
        if (!room(row)) {
          next()
          center(true)
          sub(true)
        }
        ops.push({ kind: 'entry', col, y, entry, stripe: i % 2 === 1, trained: entry.trained })
        y += row
      }
    }
  }
  return { ops, columns: ops.length === 0 ? 0 : col + 1 }
}
/** The tallest row at which everything fits in this many columns. */
function tallestRow(sections: readonly GridSection[], columns: number, height: number): number {
  let lo = 3
  let hi = 16
  if (flow(sections, lo, height).columns > columns) return lo
  while (hi - lo > 0.02) {
    const mid = (lo + hi) / 2
    if (flow(sections, mid, height).columns <= columns) lo = mid
    else hi = mid
  }
  return Math.floor(lo * 100) / 100
}
/** The time as it is printed: 6a–2:30p, with an end past midnight shown as the hour it is. */
export const timeText = (e: GridEntry): string => formatRange(e.startMin, e.endMin)
/** What an entry needs, as a fixed part and a part that grows with the type, to fit its column. */
function need(e: GridEntry, m: Measure) {
  const badge = e.badges.reduce((sum, b) => sum + m.width(b, true) * 0.6, 0)
  const chips = e.badges.length
  return {
    scaled:
      m.width(e.name, true) + badge + m.width(WIDEST_TIME, false) + m.width(WIDEST_HOURS, true),
    fixed: chips * CHIP_PAD + Math.max(0, chips - 1) * CHIP_GAP + (chips > 0 ? 5 : 0) + 4 + 4 + 5,
  }
}
/**
 * The most that fits: the number of columns that allows the largest type, with the rows spread
 * over the page's height. More people means smaller type, never a second page.
 */
export function layoutGrid(
  sections: readonly GridSection[],
  m: Measure,
  page: Page = LETTER_PORTRAIT,
): GridLayout {
  const top = page.margin + page.header
  const bodyHeight = page.height - page.margin - top
  const entries = sections.flatMap((s) => s.groups.flatMap((g) => g.entries))
  const needs = entries.map((e) => need(e, m))
  let best: GridLayout | null = null
  for (const columns of [3, 4, 5, 6]) {
    const colWidth = (page.width - 2 * page.margin - page.gap * (columns - 1)) / columns
    const row = tallestRow(sections, columns, bodyHeight)
    const fits = flow(sections, row, bodyHeight).columns <= columns
    // As large as the rows allow, then as large as the narrowest column allows.
    let font = Math.min(row * 0.84, MAX_FONT)
    for (const n of needs) font = Math.min(font, (colWidth - n.fixed) / n.scaled)
    font = Math.max(MIN_FONT, Math.floor(font * 20) / 20)
    if (!fits && columns < 6) continue
    if (best === null || font > best.font) {
      const { ops } = flow(sections, row, bodyHeight)
      best = { columns, colWidth, row, font, ops, top, bodyHeight, people: entries.length }
    }
  }
  if (best) return best
  const colWidth = (page.width - 2 * page.margin - page.gap * 5) / 6
  const row = 3
  return {
    columns: 6,
    colWidth,
    row,
    font: MIN_FONT,
    ops: flow(sections, row, bodyHeight).ops,
    top,
    bodyHeight,
    people: entries.length,
  }
}
export { shiftHours }
