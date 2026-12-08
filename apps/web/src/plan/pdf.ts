import { PDFDocument, type PDFFont, PDFTextField, StandardFonts } from '@cantoo/pdf-lib'
import type { PlanData, PlanRow } from './data'
import { formatPlanDate } from './data'

export const TEMPLATE_URL = '/templates/Target_2410_Daily_Plan_Blank.pdf'
const ROWS_PER_PAGE = 60
/**
 * The lines people write on by hand. A viewer shrinks what is typed in them to fit (a type size of
 * 0), so a long note is not cut off. The table keeps one fixed size per column so its rows match.
 */
const FREE_WRITING = /^(Notes|Start_of_Shift|Support_Planning|CheckIn|CallOut)_\d+$/
/**
 * Standard PDF fonts cover Western European letters only. A nickname with a Hawaiian okina or a
 * macron would stop the whole PDF from being made, so those become their plain forms.
 */
export function pdfSafe(text: string): string {
  return text
    .replace(/[\u02bb\u2018\u2019\u02bc]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\x20-\x7e]/g, '?')
}

/** The largest size, down to a floor, at which the text fits the box. */
function sizeToFit(font: PDFFont, text: string, width: number, max: number, min = 5): number {
  let size = max
  while (size > min && font.widthOfTextAtSize(text, size) > width - 3) size -= 0.25
  return size
}

/** Each box of the template: the field name pattern, the largest text size it takes. */
async function fillPage(
  template: Uint8Array,
  page: { data: PlanData; rows: PlanRow[]; first: boolean; number: number; of: number },
  flatten: boolean,
): Promise<PDFDocument> {
  const doc = await PDFDocument.load(template)
  const font = await doc.embedFont(StandardFonts.Helvetica)
  const form = doc.getForm()
  const put = (name: string, text: string, max: number) => {
    const field = form.getTextField(name)
    const value = pdfSafe(text)
    const width = field.acroField.getWidgets()[0]?.getRectangle().width ?? 60
    field.setText(value)
    // The template's boxes name no font, so give each one a size here; the embedded font draws it.
    field.acroField.setDefaultAppearance(`/Helv ${sizeToFit(font, value, width, max)} Tf 0 g`)
  }
  const { data } = page
  put('Todays_Date', formatPlanDate(data.date), 8)
  page.rows.forEach((row, i) => {
    const n = i + 1
    put(`TM_Name_${n}`, `${row.name} (${row.length})`, 7)
    put(`Shift_${n}`, row.shift, 6.5)
    if (row.break) put(`Break_${n}`, row.break, 6.5)
    if (row.meal) put(`Meal_${n}`, row.meal, 6.5)
  })
  if (page.first) {
    if (data.forecastOpu) put('Forecast_OPU', data.forecastOpu, 8)
    if (data.forecastSfs) put('Forecast_SFS', data.forecastSfs, 8)
    // The sheet has room for 7 spikes. More than that are left off rather than crowded in.
    data.spikes.slice(0, 7).forEach((s, i) => {
      put(`Spike_Time_C1_R${i + 1}`, s.time, 8)
      put(`Spike_Time_C2_R${i + 1}`, s.delta, 8)
    })
    // Two columns of 13 for the SFS team, filled down the first column and then the second.
    const sfs =
      data.sfs.length > 26 ? [...data.sfs.slice(0, 25), `+${data.sfs.length - 25} more`] : data.sfs
    for (const [i, name] of sfs.entries())
      put(`SFS_Team_C${i < 13 ? 1 : 2}_R${(i % 13) + 1}`, name, 8)
    const training =
      data.training.length > 8
        ? [...data.training.slice(0, 7), `+${data.training.length - 7} more`]
        : data.training
    for (const [i, name] of training.entries()) put(`Workday_Training_${i + 1}`, name, 8)
    const shown = data.callOuts.length > 8 ? data.callOuts.slice(0, 7) : data.callOuts
    for (const [i, name] of shown.entries()) put(`CallOut_${i + 1}`, name, 8)
    if (data.callOuts.length > 8) put('CallOut_8', `+${data.callOuts.length - 7} more`, 8)
  }
  const first = doc.getPage(0)
  if (page.of > 1)
    first.drawText(`Page ${page.number} of ${page.of}`, { x: 300, y: 757, size: 8, font })
  form.updateFieldAppearances(font)
  // After drawing, because drawing writes the size it worked out into each box. What is drawn stays;
  // typing over it in a viewer fits to the box.
  for (const field of form.getFields())
    if (FREE_WRITING.test(field.getName()) && field instanceof PDFTextField) {
      field.acroField.setDefaultAppearance('/Helv 0 Tf 0 g')
      for (const widget of field.acroField.getWidgets())
        widget.setDefaultAppearance('/Helv 0 Tf 0 g')
    }
  if (flatten) form.flatten()
  return doc
}

/**
 * Fills the Daily Plan. The boxes stay fillable, so anything can still be typed over in a PDF
 * viewer. More than 60 team members continue onto further pages that repeat the date and table;
 * those pages are flattened (the text becomes part of the page), because every page of the
 * template has boxes with the same names and one document cannot hold two boxes of a name. Pass
 * `flatten` to flatten the first page too.
 */
export async function fillPlan(
  template: Uint8Array,
  data: PlanData,
  options: { flatten?: boolean } = {},
): Promise<Uint8Array> {
  const chunks: PlanRow[][] = []
  for (let i = 0; i < Math.max(1, data.rows.length); i += ROWS_PER_PAGE)
    chunks.push(data.rows.slice(i, i + ROWS_PER_PAGE))
  const fill = (rows: PlanRow[], i: number, flatten: boolean) =>
    fillPage(template, { data, rows, first: i === 0, number: i + 1, of: chunks.length }, flatten)
  // The first page is the one that keeps its boxes, and the others are copied onto it.
  const doc = await fill(chunks[0] ?? [], 0, options.flatten ?? false)
  for (const [i, rows] of chunks.entries()) {
    if (i === 0) continue
    const [copied] = await doc.copyPages(await fill(rows, i, true), [0])
    if (copied) doc.addPage(copied)
  }
  return doc.save()
}
