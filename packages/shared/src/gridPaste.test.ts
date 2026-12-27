import { describe, expect, it } from 'vitest'
import {
  CENTER_SEPARATOR,
  mergeSplits,
  PASTE_CENTERS,
  parseGridPaste,
  parseGridTime,
  placeOnGrid,
  splitBadges,
  tidyName,
} from './gridPaste'

const h = (hours: number, minutes = 0) => hours * 60 + minutes
// Made-up people in the shape of the real grid: a department with its count glued on, then groups
// and roles, then one line a person.
const GRID = `AP2
Asset Protection
APS
Aaa, Pat (1001)12p-830p (8.00)
Target Security Specialist
Bbb, Sam (1002)9a-2p (5.00)
Food and Beverage3
Consumables
Consumables
Ccc, Lee (1003)TL6a-230p (8.00)
BUN, SONIA (1004)6p-10p (4.00)
est, marc (1005)10p-6a (7.50)
Fulfillment5
Fulfillment
Fulfillment
Ddd, Kim (1006)ODTM4a-915a (5.25)
Eee, Jo (1007)mSE330p-12a (8.00)
Fff, Al (1008)m3p-9p (5.50)
Ggg, RJ (1009)TL630a-3p (8.00)
KWO, WESLEY (1010)1a-830a (7.00)
General Merchandise4
General Merchandise
General Merchandise
Hhh, Ivy (1011)5a-130p (8.00)
Inbound - Outbound
Inbound
Iii, Max (1012)SE9p-5a (7.50)
Receive - Reverse
BOY, GRACE (1013)5a-130p (8.00)
Presentation
Presentation
Jjj, Zoe (1014)5a-130p (8.00)
Service and Engagement6
Service and Engagement
Cash Office
Kkk, Lilia (1015) *6a-8a (2.00)
Checkout Advocate
Kkk, Lilia (1015) *8a-2p (5.50)
Lll, Samuel (1016) *1p-130p (0.50)
Service Advocate
Lll, Samuel (1016) *9a-1p (4.00)
Lll, Samuel (1016) *130p-6p (4.00)
Service and Engagement TL
Mmm, James (1017)TL8a-4p (7.50)
Store Leadership2
Closing
Closing Expert
Nnn, Ryan (1018)6p-12a (5.50)
Closing Team Leader
Ooo, Brandon (1019)TL4p-1230a (8.00)
Support2
Human Resources
Human Resources
Ppp, Miki (1020)TL6a-230p (8.00)
Training
Training
Training6115a-130a (24.25)`

const byId = (rows: ReturnType<typeof parseGridPaste>['rows']) =>
  new Map(rows.map((r) => [r.employeeId + r.startMin, r]))

describe('parseGridTime', () => {
  it('reads the grid’s times', () => {
    expect(parseGridTime('6', 'a')).toBe(h(6))
    expect(parseGridTime('230', 'p')).toBe(h(14, 30))
    expect(parseGridTime('1230', 'p')).toBe(h(12, 30))
    expect(parseGridTime('12', 'p')).toBe(h(12))
    expect(parseGridTime('12', 'a')).toBe(0)
    expect(parseGridTime('1215', 'a')).toBe(15)
    expect(parseGridTime('545', 'p')).toBe(h(17, 45))
  })
  it('refuses what is not a time', () => {
    expect(parseGridTime('13', 'p')).toBeNull()
    expect(parseGridTime('375', 'a')).toBeNull()
    expect(parseGridTime('', 'a')).toBeNull()
    expect(parseGridTime('12345', 'a')).toBeNull()
  })
})

describe('splitBadges', () => {
  it('splits the badges the grid runs together', () => {
    expect(splitBadges('mSE')).toEqual(['m', 'SE'])
    expect(splitBadges('ODTM')).toEqual(['ODTM'])
    expect(splitBadges('TL')).toEqual(['TL'])
    expect(splitBadges('')).toEqual([])
  })
  it('keeps a custom badge as written, and splits it from the ones it is next to', () => {
    expect(splitBadges('ABC')).toEqual(['ABC'])
    expect(splitBadges('ABCSE')).toEqual(['ABC', 'SE'])
  })
})

describe('tidyName', () => {
  it('tidies all capitals and all lowercase, and leaves mixed case alone', () => {
    expect(tidyName('BUN, SONIA')).toBe('Bun, Sonia')
    expect(tidyName('est, marc')).toBe('Est, Marc')
    expect(tidyName('kat, Frank')).toBe('Kat, Frank')
    expect(tidyName('Fra, JaKaiya')).toBe('Fra, JaKaiya')
    expect(tidyName('Tan, LaTara')).toBe('Tan, LaTara')
  })
  it('keeps two-letter first names in capitals', () => {
    expect(tidyName('Esc, RJ')).toBe('Esc, RJ')
    expect(tidyName('DAY, TJ')).toBe('Day, TJ')
    expect(tidyName('Dam, JD')).toBe('Dam, JD')
  })
  it('closes up a space before the comma, and handles hyphens and apostrophes', () => {
    expect(tidyName('Pe , Maureen')).toBe('Pe, Maureen')
    expect(tidyName("O'NEIL-SMITH, ANN")).toBe("O'Neil-Smith, Ann")
  })
})

describe('placeOnGrid', () => {
  it('uses the store’s names, not the grid’s', () => {
    expect(placeOnGrid('Food and Beverage', 'Consumables')?.center).toBe('Market')
    expect(placeOnGrid('Store Leadership', 'Closing Expert')?.center).toBe('Closing')
    expect(placeOnGrid('Store Leadership', 'Closing Team Leader')?.center).toBe('Closing')
    expect(placeOnGrid('Support', 'Human Resources')?.center).toBe('HR')
  })
  it('makes Inbound its own center, though the grid has it under General Merchandise', () => {
    expect(placeOnGrid('General Merchandise', 'Inbound')?.center).toBe('Inbound')
    expect(placeOnGrid('General Merchandise', 'General Merchandise')?.center).toBe(
      'General Merchandise',
    )
  })
  it('puts Asset Protection roles on as badges', () => {
    expect(placeOnGrid('AP', 'APS')).toEqual({ center: 'AP', badges: ['APS'] })
    expect(placeOnGrid('AP', 'Target Security Specialist')).toEqual({
      center: 'AP',
      badges: ['TSS'],
    })
  })
  it('knows no place for a department it has not been told about', () => {
    expect(placeOnGrid('Pharmacy', 'Pharmacy')).toBeNull()
  })
  it('only ever names centers that are on the list', () => {
    const departments = [
      ['AP', 'APS'],
      ['Food and Beverage', 'Consumables'],
      ['Food Service', 'Starbucks'],
      ['Food Service', 'Target Cafe'],
      ['General Merchandise', 'Presentation'],
      ['General Merchandise', 'Receive - Reverse'],
      ['Service and Engagement', 'Cash Office'],
      ['Service and Engagement', 'Checkout Advocate'],
      ['Service and Engagement', 'Front of Store Attendant'],
      ['Service and Engagement', 'Order Pickup'],
      ['Service and Engagement', 'Service Advocate'],
      ['Service and Engagement', 'Service and Engagement TL'],
      ['Specialty Sales', 'Style'],
      ['Specialty Sales', 'Beauty'],
      ['Specialty Sales', 'Beauty Studio'],
      ['Specialty Sales', 'Tech'],
      ['Specialty Sales', 'Visual Merchandiser'],
      ['Property Management', 'PM Lead'],
    ] as const
    for (const [d, header] of departments) {
      const center = placeOnGrid(d, header)?.center ?? ''
      expect(PASTE_CENTERS, `${d} / ${header}`).toContain(center)
    }
  })
})

describe('parseGridPaste', () => {
  const result = parseGridPaste(GRID)
  it('reads every person, and nobody under Training', () => {
    expect(result.rows).toHaveLength(23)
    expect(result.rows.some((r) => r.gridName.includes('Training'))).toBe(false)
  })
  it('agrees with the counts on the grid', () => {
    expect(result.notes).toEqual([])
    const fulfillment = result.counts.find((c) => c.department === 'Fulfillment')
    expect(fulfillment).toEqual({ department: 'Fulfillment', expected: 5, read: 5 })
  })
  it('counts the training line toward its department, so it is not a mismatch', () => {
    // Support says 2: one person, and the training line.
    const support = result.counts.find((c) => c.department === 'Support')
    expect(support).toEqual({ department: 'Support', expected: 2, read: 2 })
  })
  it('places people by department and the header above them', () => {
    const centers = new Map(result.rows.map((r) => [r.employeeId, r.center]))
    expect(centers.get('1001')).toBe('AP')
    expect(centers.get('1003')).toBe('Market')
    expect(centers.get('1006')).toBe('Fulfillment')
    expect(centers.get('1012')).toBe('Inbound')
    expect(centers.get('1013')).toBe(`General Merchandise${CENTER_SEPARATOR}Receiving`)
    expect(centers.get('1014')).toBe(`General Merchandise${CENTER_SEPARATOR}Presentation`)
    expect(centers.get('1017')).toBe(`Service and Engagement${CENTER_SEPARATOR}Team Leaders`)
    expect(centers.get('1018')).toBe('Closing')
    expect(centers.get('1019')).toBe('Closing')
    expect(centers.get('1020')).toBe('HR')
  })
  it('reads badges, the team lead flag, and the Asset Protection roles', () => {
    const rows = byId(result.rows)
    expect(rows.get(`1003${h(6)}`)).toMatchObject({ badges: ['TL'], isTl: true })
    expect(rows.get(`1006${h(4)}`)).toMatchObject({ badges: ['ODTM'], isTl: false })
    expect(rows.get(`1007${h(15, 30)}`)).toMatchObject({ badges: ['m', 'SE'] })
    expect(rows.get(`1008${h(15)}`)).toMatchObject({ badges: ['m'] })
    expect(rows.get(`1001${h(12)}`)?.badges).toEqual(['APS'])
    expect(rows.get(`1002${h(9)}`)?.badges).toEqual(['TSS'])
  })
  it('puts a shift that ends at or before it starts into the next day', () => {
    const rows = byId(result.rows)
    expect(rows.get(`1005${h(22)}`)).toMatchObject({ startMin: h(22), endMin: h(30) })
    expect(rows.get(`1007${h(15, 30)}`)?.endMin).toBe(1440)
    expect(rows.get(`1012${h(21)}`)).toMatchObject({ endMin: h(29) })
    // Early in the morning is the same day.
    expect(rows.get(`1010${h(1)}`)).toMatchObject({ startMin: h(1), endMin: h(8, 30) })
  })
  it('tidies names, leaving two-letter first names alone', () => {
    const names = result.rows.map((r) => r.gridName)
    expect(names).toContain('Bun, Sonia')
    expect(names).toContain('Est, Marc')
    expect(names).toContain('Ggg, RJ')
    expect(names).toContain('Kwo, Wesley')
  })
  it('marks the shifts the grid starred', () => {
    expect(result.rows.filter((r) => r.split).map((r) => r.employeeId)).toEqual([
      '1015',
      '1015',
      '1016',
      '1016',
      '1016',
    ])
  })
  it('tells you about a work center it does not know, and still places them', () => {
    const r = parseGridPaste('Pharmacy2\nPharmacy\nTechs\nAaa, Pat (1001)8a-4p (8.00)')
    expect(r.rows[0]?.center).toBe(`Pharmacy${CENTER_SEPARATOR}Techs`)
    expect(r.rows[0]?.warnings[0]).toMatch(/New work center/)
    expect(r.notes.some((n) => n.includes('New work center'))).toBe(true)
  })
  it('says when a count on the grid does not match what was read', () => {
    const r = parseGridPaste('Fulfillment3\nFulfillment\nFulfillment\nAaa, Pat (1001)8a-4p (8.00)')
    expect(r.notes).toEqual(['The grid says Fulfillment has 3 but 1 were read.'])
  })
  it('reports a line it cannot read, without stopping', () => {
    const r = parseGridPaste(
      'Fulfillment2\nFulfillment\nFulfillment\nAaa, Pat (1001)garbled\nBbb, Al (1002)8a-4p (8.00)',
    )
    expect(r.rows).toHaveLength(1)
    expect(r.notes).toContain('Could not read: Aaa, Pat (1001)garbled')
  })
  it('reads a paste that has tabs, extra spaces and Windows line endings', () => {
    const r = parseGridPaste(
      'Fulfillment1\r\nFulfillment\r\nFulfillment\r\nAaa,\u00a0Pat (1001)\t TL 630a - 3p (8.00)\r\n',
    )
    expect(r.rows[0]).toMatchObject({
      gridName: 'Aaa, Pat',
      badges: ['TL'],
      startMin: h(6, 30),
      endMin: h(15),
    })
  })
  it('reads a person whose name and shift came on separate lines, or in separate boxes', () => {
    const r = parseGridPaste(
      'Fulfillment2\nFulfillment\nFulfillment\nAaa, Pat (1001)\nTL 6a-230p (8.00)\nBbb, Al (1002) *\n\n7a-330p\n',
    )
    expect(r.rows.map((x) => [x.gridName, x.badges, x.startMin, x.endMin])).toEqual([
      ['Aaa, Pat', ['TL'], h(6), h(14, 30)],
      ['Bbb, Al', [], h(7), h(15, 30)],
    ])
    expect(r.rows[1]?.split).toBe(true)
    expect(r.notes).toEqual([])
  })
  it('reads nothing from text that is not a grid', () => {
    expect(parseGridPaste('hello there').rows).toEqual([])
    expect(parseGridPaste('').rows).toEqual([])
  })
})

describe('mergeSplits', () => {
  const rows = parseGridPaste(GRID).rows
  const merged = mergeSplits(rows)
  it('joins shifts that run into each other inside one work center', () => {
    const lilia = merged.filter((r) => r.employeeId === '1015')
    expect(lilia).toHaveLength(1)
    expect(lilia[0]).toMatchObject({ startMin: h(6), endMin: h(14) })
    // The center they spend the most time in.
    expect(lilia[0]?.center).toBe(`Service and Engagement${CENTER_SEPARATOR}Checkout Advocate`)
    const samuel = merged.filter((r) => r.employeeId === '1016')
    expect(samuel).toHaveLength(1)
    expect(samuel[0]).toMatchObject({ startMin: h(9), endMin: h(18) })
  })
  it('leaves everyone else alone', () => {
    expect(merged).toHaveLength(20)
    expect(merged.filter((r) => !r.split)).toHaveLength(18)
  })
  it('keeps shifts apart when they are in different work centers, or have a gap', () => {
    const base = {
      gridName: 'Aaa, Pat',
      employeeId: '1',
      badges: [],
      isTl: false,
      split: true,
      warnings: [],
    }
    const apart = mergeSplits([
      { ...base, center: 'General Merchandise', startMin: h(5), endMin: h(9) },
      { ...base, center: 'Fulfillment', startMin: h(9), endMin: h(13, 30) },
    ])
    expect(apart.map((r) => r.center).sort()).toEqual(['Fulfillment', 'General Merchandise'])
    const gap = mergeSplits([
      { ...base, center: 'Fulfillment', startMin: h(6), endMin: h(10) },
      { ...base, center: 'Fulfillment', startMin: h(14), endMin: h(18) },
    ])
    expect(gap).toHaveLength(2)
  })
})

describe('the grid as it comes when copied straight from the page', () => {
  const rowsOf = (text: string) =>
    parseGridPaste(text).rows.map((r) => [r.employeeId, r.center, r.startMin, r.endMin, r.badges])
  const expected = rowsOf(GRID)
  // The same grid with each department's count on a line of its own.
  const separateCounts = GRID.replace(/^([A-Za-z &-]+?)(\d+)$/gm, '$1\n$2')
  it('reads a count that is on its own line, like one glued to the name', () => {
    expect(separateCounts).not.toBe(GRID)
    expect(rowsOf(separateCounts)).toEqual(expected)
    const result = parseGridPaste(separateCounts)
    expect(result.notes).toEqual([])
    expect(result.counts.find((c) => c.department === 'Fulfillment')).toEqual({
      department: 'Fulfillment',
      expected: 5,
      read: 5,
    })
  })
  it('reads counts that are separated by a space or a tab', () => {
    expect(rowsOf(GRID.replace(/^([A-Za-z &-]+?)(\d+)$/gm, '$1 $2'))).toEqual(expected)
    expect(rowsOf(GRID.replace(/^([A-Za-z &-]+?)(\d+)$/gm, '$1\t$2'))).toEqual(expected)
  })
  it('reads a paste with no counts at all, telling the departments by name', () => {
    const none = GRID.replace(/^([A-Za-z &-]+?)(\d+)$/gm, '$1')
    expect(rowsOf(none)).toEqual(expected)
  })
  it('reads names, badges, shifts and hours that each come on a line of their own', () => {
    const cells = separateCounts.replace(
      /^(.+? \(\d{4}\))( \*)?([A-Za-z]*)(\d{1,4}[ap]-\d{1,4}[ap]) (\(\d+\.\d\d\))$/gm,
      (_m, who, star, badge, shift, hours) =>
        [`${who}${star ?? ''}`, badge, shift, hours].filter(Boolean).join('\n'),
    )
    expect(cells.split('\n').length).toBeGreaterThan(separateCounts.split('\n').length)
    expect(rowsOf(cells)).toEqual(expected)
  })
  it('reads the paste with blank lines between everything', () => {
    expect(rowsOf(separateCounts.split('\n').join('\n\n'))).toEqual(expected)
  })
})
