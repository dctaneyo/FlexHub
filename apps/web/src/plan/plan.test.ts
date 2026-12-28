import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { PDFDocument } from '@cantoo/pdf-lib'
import { describe, expect, it } from 'vitest'
import type { EntryRow, SpikeRow } from '../schedule/model'
import type { Member } from '../team/roster'
import { buildPlan, formatPlanDate, gridTime, type PlanData, shiftLength } from './data'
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
  sfs: false,
  training: false,
  partnerId: null,
  arrivedMin: null,
  leftMin: null,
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
  takenAt: null,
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

describe('shiftLength', () => {
  it('counts the whole scheduled shift, meal included', () => {
    expect([510, 480, 465, 315, 240].map((m) => shiftLength(0, m))).toEqual([
      '8.5',
      '8',
      '7.75',
      '5.25',
      '4',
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
    member('late', 'Late', 1320, 1700),
    member('short', 'Short', 600, 720),
    member('five', 'Five', 600, 900),
  ]
  const spikes: SpikeRow[] = [{ id: 's', startMin: 600, delta: 15 }]
  const plan = buildPlan({
    date: '2026-12-01',
    forecastOpu: '1200',
    forecastSfs: '300',
    members,
    entries: [
      entry('a', 'break', 480),
      entry('a', 'meal', 600),
      entry('c', 'break', 720),
      entry('five', 'break', 700),
    ],
    spikes,
  })
  it('lists the team in start order, without leads, call-outs or anyone who schedules themselves', () => {
    expect(plan.rows.map((r) => r.name)).toEqual(['Alva', 'Cole', 'Five', 'Short'])
    expect(plan.selfScheduled).toBe(2)
  })
  it('gives each shift its length, with the meal left in', () => {
    expect(plan.rows.map((r) => r.length)).toEqual(['8.5', '8', '5', '2'])
  })
  it('shows times, a blank when not planned yet, and --- where the shift is too short to need one', () => {
    expect(plan.rows[0]).toEqual({
      name: 'Alva',
      length: '8.5',
      shift: '6a-230p',
      break: '8:00',
      meal: '10:00',
    })
    expect(plan.rows[1]).toMatchObject({ break: '12:00', meal: '' })
    expect(plan.rows[2]).toMatchObject({ break: '11:40', meal: '---' })
    expect(plan.rows[3]).toMatchObject({ break: '---', meal: '---' })
  })
  it('names the SFS team and who is in Workday training, even leads and call-outs excluded', () => {
    const marked = buildPlan({
      date: '2026-12-01',
      forecastOpu: '',
      forecastSfs: '',
      members: [
        member('a', 'Alva', 360, 870, { sfs: true }),
        member('b', 'Bock', 360, 870, { training: true }),
        member('c', 'Cole', 360, 870, { sfs: true, callOut: true }),
        member('d', 'Dunn', 360, 870, { sfs: true, isTl: true }),
      ],
      entries: [],
      spikes: [],
    })
    expect(marked.sfs).toEqual(['Alva'])
    expect(marked.training).toEqual(['Bock'])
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
      length: '8.5',
      shift: '6a-230p',
      break: '8:00',
      meal: '10:00',
    }))
  const data = (n: number): PlanData => ({
    date: '2026-12-01',
    forecastOpu: '1200',
    forecastSfs: '300',
    rows: rows(n),
    selfScheduled: 0,
    sfs: ['Sam', 'Pat'],
    training: ['Ren'],
    support: [],
    spikes: [{ time: '10:00a', delta: '+15' }],
    callOuts: ['Out'],
  })

  it('fills the boxes of the template', async () => {
    const bytes = await fillPlan(template, data(3))
    const form = (await PDFDocument.load(bytes)).getForm()
    expect(form.getTextField('Todays_Date').getText()).toBe('Tue, 12/1/2026')
    expect(form.getTextField('Forecast_OPU').getText()).toBe('1200')
    expect(form.getTextField('TM_Name_3').getText()).toBe('Person 3 (8.5)')
    expect(form.getTextField('Break_1').getText()).toBe('8:00')
    expect(form.getTextField('Spike_Time_C2_R1').getText()).toBe('+15')
    expect(form.getTextField('CallOut_1').getText()).toBe('Out')
    expect(form.getTextField('SFS_Team_C1_R1').getText()).toBe('Sam')
    expect(form.getTextField('SFS_Team_C1_R2').getText()).toBe('Pat')
    expect(form.getTextField('Workday_Training_1').getText()).toBe('Ren')
    expect(form.getTextField('TM_Name_4').getText() ?? '').toBe('')
  })

  it('makes one page for a normal day, with the boxes still fillable', async () => {
    const doc = await PDFDocument.load(await fillPlan(template, data(67 - 7)))
    expect(doc.getPageCount()).toBe(1)
    expect(doc.getForm().getFields().length).toBeGreaterThan(300)
  })
  it('sizes the lines people write on to fit, and keeps the table at one size per column', async () => {
    const form = (await PDFDocument.load(await fillPlan(template, data(3)))).getForm()
    const size = (name: string) =>
      /([\d.\\0-9]+)\s+Tf/.exec(form.getTextField(name).acroField.getDefaultAppearance() ?? '')?.[1]
    for (const name of [
      'Notes_1',
      'Start_of_Shift_1',
      'Support_Planning_1',
      'CheckIn_1',
      'CallOut_1',
    ])
      expect(size(name)).toBe('0')
    for (const name of ['TM_Name_1', 'Shift_1', 'Break_1', 'Meal_1', 'Forecast_OPU'])
      expect(size(name)).not.toBe('0')
  })
  it('lets what was filled in be typed over, and saved again', async () => {
    const doc = await PDFDocument.load(await fillPlan(template, data(3)))
    const form = doc.getForm()
    form.getTextField('Break_1').setText('9:15')
    form.getTextField('TM_Name_4').setText('Added by hand')
    const again = (await PDFDocument.load(await doc.save())).getForm()
    expect(again.getTextField('Break_1').getText()).toBe('9:15')
    expect(again.getTextField('TM_Name_4').getText()).toBe('Added by hand')
    expect(again.getTextField('Meal_1').getText()).toBe('10:00')
  })
  it('can still flatten the page, so the text cannot be changed', async () => {
    const doc = await PDFDocument.load(await fillPlan(template, data(3), { flatten: true }))
    expect(doc.getForm().getFields()).toHaveLength(0)
  })
  it('keeps the first page fillable when a day runs onto a second page', async () => {
    const doc = await PDFDocument.load(await fillPlan(template, data(61)))
    expect(doc.getPageCount()).toBe(2)
    const form = doc.getForm()
    expect(form.getTextField('TM_Name_1').getText()).toBe('Person 1 (8.5)')
    // The 61st person is the first row of the second page, which is flat: not a box on page one.
    expect(form.getTextField('TM_Name_60').getText()).toBe('Person 60 (8.5)')
    expect(form.getFields().length).toBeGreaterThan(300)
  })

  it('continues onto a second page after 60 rows, and a third after 120', async () => {
    expect((await PDFDocument.load(await fillPlan(template, data(61)))).getPageCount()).toBe(2)
    expect((await PDFDocument.load(await fillPlan(template, data(121)))).getPageCount()).toBe(3)
  })

  it('fills the SFS and training boxes across two columns, and says when there are more than fit', async () => {
    const many: PlanData = {
      ...data(1),
      sfs: Array.from({ length: 30 }, (_, i) => `S${i + 1}`),
      training: Array.from({ length: 10 }, (_, i) => `T${i + 1}`),
    }
    const form = (await PDFDocument.load(await fillPlan(template, many))).getForm()
    expect(form.getTextField('SFS_Team_C1_R13').getText()).toBe('S13')
    expect(form.getTextField('SFS_Team_C2_R1').getText()).toBe('S14')
    expect(form.getTextField('SFS_Team_C2_R13').getText()).toBe('+5 more')
    expect(form.getTextField('Workday_Training_7').getText()).toBe('T7')
    expect(form.getTextField('Workday_Training_8').getText()).toBe('+3 more')
  })

  it('handles an empty day, long names, and many call-outs and spikes', async () => {
    const big: PlanData = {
      ...data(1),
      rows: [
        {
          name: 'Wolfeschlegelstein Maximilian',
          length: '8.5',
          shift: '1030a-7p',
          break: '12:45',
          meal: '10:30',
        },
      ],
      spikes: Array.from({ length: 9 }, (_, i) => ({ time: `${i + 1}:00a`, delta: '+5' })),
      callOuts: Array.from({ length: 11 }, (_, i) => `Person ${i}`),
    }
    expect((await PDFDocument.load(await fillPlan(template, big))).getPageCount()).toBe(1)
    expect(
      (await PDFDocument.load(await fillPlan(template, { ...data(0), rows: [] }))).getPageCount(),
    ).toBe(1)
    const form = (await PDFDocument.load(await fillPlan(template, big))).getForm()
    expect(form.getTextField('CallOut_8').getText()).toBe('+4 more')
  })
})
