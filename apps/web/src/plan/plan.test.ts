import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { PDFDocument } from '@cantoo/pdf-lib'
import { describe, expect, it } from 'vitest'
import type { EntryRow, SpikeRow } from '../schedule/model'
import type { Member } from '../team/roster'
import { buildPlan, formatPlanDate, gridTime, type PlanData } from './data'
import { fillPlan, pdfSafe } from './pdf'

const template = new Uint8Array(
  readFileSync(
    resolve(import.meta.dirname, '../../public/templates/Target_2410_Daily_Plan_Blank.pdf'),
  ),
)
const member = (
  id: string,
  name: string,
  startMin: number,
  endMin: number,
  extra: Partial<Member> = {},
): Member => ({
  id,
  personId: `p-${id}`,
  gridName: name,
  preferredName: '',
  employeeId: '',
  name,
  startMin,
  endMin,
  badges: [],
  isTl: false,
  callOut: false,
  ...extra,
})
const entry = (shiftId: string, kind: 'break' | 'meal', startMin: number): EntryRow => ({
  id: `${shiftId}${kind}`,
  shiftId,
  kind,
  startMin,
  lengthMin: kind === 'break' ? 15 : 30,
  locked: false,
  reason: null,
})

describe('gridTime', () => {
  it('writes times the way the grid does', () => {
    expect([360, 390, 615, 720, 0, 1380].map(gridTime)).toEqual([
      '6a',
      '630a',
      '1015a',
      '12p',
      '12a',
      '11p',
    ])
  })
})

describe('buildPlan', () => {
  const members = [
    member('c', 'Cole', 600, 1080),
    member('a', 'Alva', 360, 870),
    member('tl', 'Lead', 300, 900, { isTl: true }),
    member('out', 'Out', 360, 870, { callOut: true }),
    member('early', 'Early', 120, 600),
    member('short', 'Short', 600, 720),
  ]
  const spikes: SpikeRow[] = [{ id: 's', startMin: 600, delta: 15 }]
  const plan = buildPlan({
    date: '2026-12-01',
    forecastOpu: '1200',
    forecastSfs: '300',
    members,
    entries: [entry('a', 'break', 480), entry('a', 'meal', 600), entry('c', 'break', 720)],
    spikes,
  })
  it('lists everyone but team leads and call-outs, earliest first', () => {
    expect(plan.rows.map((r) => r.name)).toEqual(['Early', 'Alva', 'Cole', 'Short'])
  })
  it('shows break and meal times, "self" for those who schedule themselves, and blanks otherwise', () => {
    expect(plan.rows[1]).toEqual({ name: 'Alva', shift: '6a-230p', break: '8:00', meal: '10:00' })
    expect(plan.rows[0]).toMatchObject({ break: 'self', meal: 'self' })
    expect(plan.rows[2]).toMatchObject({ break: '12:00', meal: '' })
    expect(plan.rows[3]).toMatchObject({ break: '', meal: '' })
  })
  it('names the spikes and the call-outs', () => {
    expect(plan.spikes).toEqual([{ time: '10:00a', delta: '+15' }])
    expect(plan.callOuts).toEqual(['Out'])
  })
})

describe('pdfSafe and formatPlanDate', () => {
  it('turns letters the standard fonts lack into plain ones', () => {
    expect(pdfSafe('Ka\u02bbiulani')).toBe("Ka'iulani")
    expect(pdfSafe('Mālia Jośe')).toBe('Malia Jose')
    expect(pdfSafe('日本')).toBe('??')
  })
  it('writes the date with its weekday', () => {
    expect(formatPlanDate('2026-12-01')).toBe('Tue, 12/1/2026')
  })
})

describe('fillPlan', () => {
  const rows = (n: number) =>
    Array.from({ length: n }, (_, i) => ({
      name: `Person ${i + 1}`,
      shift: '6a-230p',
      break: '8:00',
      meal: '10:00',
    }))
  const data = (n: number): PlanData => ({
    date: '2026-12-01',
    forecastOpu: '1200',
    forecastSfs: '300',
    rows: rows(n),
    spikes: [{ time: '10:00a', delta: '+15' }],
    callOuts: ['Out'],
  })

  it('fills the boxes of the template', async () => {
    const bytes = await fillPlan(template, data(3), { keepEditable: true })
    const form = (await PDFDocument.load(bytes)).getForm()
    expect(form.getTextField('Todays_Date').getText()).toBe('Tue, 12/1/2026')
    expect(form.getTextField('Forecast_OPU').getText()).toBe('1200')
    expect(form.getTextField('TM_Name_3').getText()).toBe('Person 3')
    expect(form.getTextField('Break_1').getText()).toBe('8:00')
    expect(form.getTextField('Spike_Time_C2_R1').getText()).toBe('+15')
    expect(form.getTextField('CallOut_1').getText()).toBe('Out')
    expect(form.getTextField('TM_Name_4').getText() ?? '').toBe('')
  })

  it('makes one flat page for a normal day', async () => {
    const doc = await PDFDocument.load(await fillPlan(template, data(67 - 7)))
    expect(doc.getPageCount()).toBe(1)
    expect(doc.getForm().getFields()).toHaveLength(0)
  })

  it('continues onto a second page after 60 rows, and a third after 120', async () => {
    expect((await PDFDocument.load(await fillPlan(template, data(61)))).getPageCount()).toBe(2)
    expect((await PDFDocument.load(await fillPlan(template, data(121)))).getPageCount()).toBe(3)
  })

  it('handles an empty day, long names, and many call-outs and spikes', async () => {
    const big: PlanData = {
      ...data(1),
      rows: [
        { name: 'Wolfeschlegelstein Maximilian', shift: '1030a-7p', break: '12:45', meal: '10:30' },
      ],
      spikes: Array.from({ length: 9 }, (_, i) => ({ time: `${i + 1}:00a`, delta: '+5' })),
      callOuts: Array.from({ length: 11 }, (_, i) => `Person ${i}`),
    }
    expect((await PDFDocument.load(await fillPlan(template, big))).getPageCount()).toBe(1)
    expect(
      (await PDFDocument.load(await fillPlan(template, { ...data(0), rows: [] }))).getPageCount(),
    ).toBe(1)
    const form = (
      await PDFDocument.load(await fillPlan(template, big, { keepEditable: true }))
    ).getForm()
    expect(form.getTextField('CallOut_8').getText()).toBe('+4 more')
  })
})
