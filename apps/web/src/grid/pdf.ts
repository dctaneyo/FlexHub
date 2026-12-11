import { PDFDocument, type PDFFont, type PDFPage, rgb, StandardFonts } from '@cantoo/pdf-lib'
import { pdfSafe } from '../plan/pdf'
import {
  CENTER_H,
  type GridLayout,
  LETTER_PORTRAIT,
  layoutGrid,
  type Measure,
  type Op,
  type Page,
  SUB_H,
  timeText,
} from './layout'
import { type GridSection, shiftHours } from './model'

const BLACK = rgb(0, 0, 0)
const WHITE = rgb(1, 1, 1)
const STRIPE = rgb(0.925, 0.925, 0.925)
const SUB_FILL = rgb(0.83, 0.83, 0.83)
const GRAY = rgb(0.55, 0.55, 0.55)
/** Text for someone called out: lighter, with a line through it. */
const OUT = rgb(0.38, 0.38, 0.38)

/** A rounded box, since the PDF library draws only square ones. */
function rounded(
  page: PDFPage,
  x: number,
  top: number,
  w: number,
  h: number,
  r: number,
  opts: { fill?: ReturnType<typeof rgb>; stroke?: ReturnType<typeof rgb>; width?: number },
) {
  const rr = Math.min(r, w / 2, h / 2)
  // The path is drawn downward from its own origin, so the origin is the top left.
  const path = `M ${rr} 0 L ${w - rr} 0 Q ${w} 0 ${w} ${rr} L ${w} ${h - rr} Q ${w} ${h} ${w - rr} ${h} L ${rr} ${h} Q 0 ${h} 0 ${h - rr} L 0 ${rr} Q 0 0 ${rr} 0 Z`
  page.drawSvgPath(path, {
    x,
    y: page.getHeight() - top,
    color: opts.fill,
    borderColor: opts.stroke,
    borderWidth: opts.stroke ? (opts.width ?? 0.5) : 0,
  })
}
const measureWith = (regular: PDFFont, bold: PDFFont): Measure => ({
  width: (text, isBold) => (isBold ? bold : regular).widthOfTextAtSize(pdfSafe(text), 1),
})
/** The longest text of this font that fits the width, shortened with two dots when it must be. */
function fitText(font: PDFFont, text: string, size: number, width: number): string {
  const safe = pdfSafe(text)
  if (font.widthOfTextAtSize(safe, size) <= width) return safe
  let cut = safe
  while (cut.length > 1 && font.widthOfTextAtSize(`${cut}..`, size) > width) cut = cut.slice(0, -1)
  return `${cut.trimEnd()}..`
}
/** Two arrowheads pointing right, ">>", centered on `cy` and starting at `x`. 6.6 points wide. */
function chevrons(page: PDFPage, x: number, cy: number, height: number) {
  const w = 2.4
  for (const dx of [0, 3.4]) {
    const left = x + dx
    for (const [from, to] of [
      [
        { x: left, y: cy + height / 2 },
        { x: left + w, y: cy },
      ],
      [
        { x: left + w, y: cy },
        { x: left, y: cy - height / 2 },
      ],
    ] as const)
      page.drawLine({ start: from, end: to, thickness: 0.95, color: BLACK })
  }
}
function drawEntry(
  page: PDFPage,
  op: Extract<Op, { kind: 'entry' }>,
  layout: GridLayout,
  x0: number,
  y0: number,
  fonts: { regular: PDFFont; bold: PDFFont },
) {
  const { entry } = op
  const { font: fs, row, colWidth } = layout
  const x1 = x0 + colWidth
  const top = y0 + op.y
  const midBase = (size: number) => page.getHeight() - top - row / 2 - size * 0.35
  if (op.stripe)
    page.drawRectangle({
      x: x0,
      y: page.getHeight() - top - row,
      width: colWidth,
      height: row,
      color: STRIPE,
    })
  // The mark for someone trained in Fulfillment sits in the gutter, so names stay in line.
  if (op.trained)
    chevrons(page, x0 - 8, page.getHeight() - top - row / 2, Math.min(row * 0.55, 4.6))
  // From the right: hours, a rule, the time, then the badges.
  const hoursW = fonts.bold.widthOfTextAtSize('10.75', fs)
  const timeW = fonts.regular.widthOfTextAtSize('12:30p–10:30p', fs)
  const hours = shiftHours(entry.startMin, entry.endMin)
  const ink = entry.callOut ? OUT : BLACK
  /** A line through what was just drawn, for someone who called out. */
  const strike = (from: number, width: number) => {
    if (!entry.callOut) return
    const y = midBase(fs) + fs * 0.33
    page.drawLine({
      start: { x: from, y },
      end: { x: from + width, y },
      thickness: Math.max(0.5, fs * 0.09),
      color: BLACK,
    })
  }
  const hoursX = x1 - 2 - fonts.bold.widthOfTextAtSize(hours, fs)
  page.drawText(hours, { x: hoursX, y: midBase(fs), size: fs, font: fonts.bold, color: ink })
  strike(hoursX, fonts.bold.widthOfTextAtSize(hours, fs))
  const rule = x1 - 2 - hoursW - 2.2
  page.drawLine({
    start: { x: rule, y: page.getHeight() - top - 0.6 },
    end: { x: rule, y: page.getHeight() - top - row + 0.6 },
    thickness: 0.5,
    color: GRAY,
  })
  const time = timeText(entry)
  const timeX = rule - 2.2 - fonts.regular.widthOfTextAtSize(time, fs)
  page.drawText(time, { x: timeX, y: midBase(fs), size: fs, font: fonts.regular, color: ink })
  strike(timeX, fonts.regular.widthOfTextAtSize(time, fs))
  let right = rule - 2.2 - timeW - 3
  const chipH = Math.min(row * 0.68, fs)
  const chipSize = fs * 0.6
  for (const badge of [...entry.badges].reverse()) {
    const w = fonts.bold.widthOfTextAtSize(pdfSafe(badge), chipSize) + 2.6
    right -= w
    const tl = badge === 'TL'
    rounded(page, right, top + (row - chipH) / 2, w, chipH, 1.2, {
      fill: tl ? BLACK : undefined,
      stroke: tl ? undefined : BLACK,
      width: 0.5,
    })
    page.drawText(pdfSafe(badge), {
      x: right + 1.3,
      y: page.getHeight() - top - row / 2 - chipSize * 0.35,
      size: chipSize,
      font: fonts.bold,
      color: tl ? WHITE : BLACK,
    })
    right -= 1
  }
  const nameX = x0 + 2
  const name = fitText(fonts.bold, entry.name, fs, right - 2 - nameX)
  page.drawText(name, { x: nameX, y: midBase(fs), size: fs, font: fonts.bold, color: ink })
  strike(nameX, fonts.bold.widthOfTextAtSize(name, fs))
}
function drawBand(
  page: PDFPage,
  op: Extract<Op, { kind: 'center' | 'sub' }>,
  layout: GridLayout,
  x0: number,
  y0: number,
  fonts: { regular: PDFFont; bold: PDFFont },
) {
  const w = layout.colWidth
  const top = y0 + op.y
  const label = `${pdfSafe(op.name).toUpperCase()}${op.cont ? '  CONT.' : ''}`
  const count = String(op.count)
  if (op.kind === 'center') {
    rounded(page, x0, top, w, CENTER_H, 2.2, { fill: BLACK })
    const size = Math.min(8.4, ((w - 40) / fonts.bold.widthOfTextAtSize(label, 1)) * 1)
    page.drawText(label, {
      x: x0 + 4,
      y: page.getHeight() - top - CENTER_H / 2 - size * 0.35,
      size,
      font: fonts.bold,
      color: WHITE,
    })
    const cs = 7.4
    const cw = fonts.bold.widthOfTextAtSize(count, cs) + 8
    rounded(page, x0 + w - cw - 3, top + 2.6, cw, CENTER_H - 5.2, 5, { stroke: WHITE, width: 0.7 })
    page.drawText(count, {
      x: x0 + w - cw - 3 + 4,
      y: page.getHeight() - top - CENTER_H / 2 - cs * 0.35,
      size: cs,
      font: fonts.bold,
      color: WHITE,
    })
    return
  }
  page.drawRectangle({
    x: x0,
    y: page.getHeight() - top - SUB_H,
    width: w,
    height: SUB_H,
    color: SUB_FILL,
  })
  page.drawRectangle({
    x: x0,
    y: page.getHeight() - top - SUB_H,
    width: 2.4,
    height: SUB_H,
    color: BLACK,
  })
  const size = 6.4
  page.drawText(fitText(fonts.bold, label, size, w - 24), {
    x: x0 + 6,
    y: page.getHeight() - top - SUB_H / 2 - size * 0.35,
    size,
    font: fonts.bold,
    color: BLACK,
  })
  page.drawText(count, {
    x: x0 + w - 3 - fonts.bold.widthOfTextAtSize(count, size),
    y: page.getHeight() - top - SUB_H / 2 - size * 0.35,
    size,
    font: fonts.bold,
    color: BLACK,
  })
}
/** The date on the left and what the marks mean on the right: only the marks that are on the page. */
function drawHeader(
  page: PDFPage,
  p: Page,
  dateText: string,
  sections: readonly GridSection[],
  fonts: { regular: PDFFont; bold: PDFFont },
) {
  const top = p.margin
  const baseline = p.height - top - 10
  page.drawText(pdfSafe(dateText), {
    x: p.margin,
    y: baseline,
    size: 9.5,
    font: fonts.bold,
    color: BLACK,
  })
  const entries = sections.flatMap((s) => s.groups.flatMap((g) => g.entries))
  const has = (b: string) => entries.some((e) => e.badges.includes(b))
  type Item = { chips: string[]; text: string; mark?: boolean; bold?: boolean }
  const items: Item[] = [
    ...(entries.some((e) => e.trained)
      ? [{ chips: [], text: 'Fulfillment trained', mark: true }]
      : []),
    ...(has('C/O') ? [{ chips: ['C/O'], text: 'Called out' }] : []),
    ...(has('TL') ? [{ chips: ['TL'], text: 'Team Leader' }] : []),
    ...(has('SE') ? [{ chips: ['SE'], text: 'Seasonal' }] : []),
    ...(has('ODTM') ? [{ chips: ['ODTM'], text: 'On Demand' }] : []),
    ...(has('m') ? [{ chips: ['m'], text: 'Minor' }] : []),
    ...(has('TSS') || has('APS')
      ? [{ chips: ['TSS', 'APS'].filter(has), text: 'Asset Protection' }]
      : []),
    { chips: [], text: 'Hours include the meal', bold: true },
  ]
  const size = 6.2
  const chipSize = 5
  const chipW = (c: string) => fonts.bold.widthOfTextAtSize(c, chipSize) + 3.6
  const widthOf = (it: Item) =>
    (it.mark ? 9.6 : 0) +
    it.chips.reduce((s, c) => s + chipW(c) + 2, 0) +
    (it.bold ? fonts.bold : fonts.regular).widthOfTextAtSize(it.text, size)
  const gap = 9
  let x = p.width - p.margin - items.reduce((s, it) => s + widthOf(it) + gap, -gap)
  for (const it of items) {
    if (it.mark) {
      chevrons(page, x, baseline + 2.2, 4.6)
      x += 9.6
    }
    for (const c of it.chips) {
      const w = chipW(c)
      const tl = c === 'TL'
      rounded(page, x, top + 3.6, w, 8.4, 1.4, {
        fill: tl ? BLACK : undefined,
        stroke: tl ? undefined : BLACK,
        width: 0.5,
      })
      page.drawText(c, {
        x: x + 1.8,
        y: baseline + 0.45,
        size: chipSize,
        font: fonts.bold,
        color: tl ? WHITE : BLACK,
      })
      x += w + 2
    }
    const font = it.bold ? fonts.bold : fonts.regular
    page.drawText(it.text, { x, y: baseline, size, font, color: BLACK })
    x += font.widthOfTextAtSize(it.text, size) + gap
  }
  page.drawLine({
    start: { x: p.margin, y: p.height - top - 17 },
    end: { x: p.width - p.margin, y: p.height - top - 17 },
    thickness: 1.6,
    color: BLACK,
  })
}
export interface GridPdf {
  bytes: Uint8Array
  /** The size of the type, in points, for the whole page. */
  font: number
  columns: number
  people: number
}
/** The size the type would be for these people, without making the file. */
export async function previewGrid(sections: readonly GridSection[]): Promise<number> {
  const doc = await PDFDocument.create()
  const regular = await doc.embedFont(StandardFonts.Helvetica)
  const bold = await doc.embedFont(StandardFonts.HelveticaBold)
  return layoutGrid(sections, measureWith(regular, bold)).font
}
/**
 * The day's team on one letter page, portrait: each work center with its sub-centers, each person
 * with badges, shift and hours. The type is as large as fits, whoever is on the page.
 */
export async function makeGridPdf(args: {
  dateText: string
  sections: readonly GridSection[]
}): Promise<GridPdf> {
  const doc = await PDFDocument.create()
  const regular = await doc.embedFont(StandardFonts.Helvetica)
  const bold = await doc.embedFont(StandardFonts.HelveticaBold)
  const fonts = { regular, bold }
  const p = LETTER_PORTRAIT
  const layout = layoutGrid(args.sections, measureWith(regular, bold), p)
  const page = doc.addPage([p.width, p.height])
  doc.setTitle(`Team grid, ${pdfSafe(args.dateText)}`)
  drawHeader(page, p, args.dateText, args.sections, fonts)
  if (layout.people === 0) {
    page.drawText('No one is selected to print.', {
      x: p.margin,
      y: p.height - 80,
      size: 10,
      font: regular,
    })
  }
  for (const op of layout.ops) {
    const x0 = p.margin + op.col * (layout.colWidth + p.gap)
    const y0 = layout.top
    if (op.kind === 'entry') drawEntry(page, op, layout, x0, y0, fonts)
    else drawBand(page, op, layout, x0, y0, fonts)
  }
  return {
    bytes: await doc.save(),
    font: layout.font,
    columns: layout.columns,
    people: layout.people,
  }
}
