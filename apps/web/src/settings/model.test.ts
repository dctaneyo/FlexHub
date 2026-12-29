import { DEFAULT_RULES } from '@flexhub/shared'
import { describe, expect, it } from 'vitest'
import {
  boundsFor,
  DEFAULT_SETTINGS,
  FIELDS,
  type FieldId,
  lengthText,
  resolveSettings,
  SETTING_KEYS,
  savedValues,
} from './model'

describe('resolveSettings', () => {
  it('is Target’s usual rules when nothing is saved', () => {
    expect(DEFAULT_SETTINGS.rules).toEqual({
      ...DEFAULT_RULES,
      break: { ...DEFAULT_RULES.break, midShiftBelow: DEFAULT_RULES.meal.minShift },
    })
    expect(DEFAULT_SETTINGS.timer).toEqual({ watchMin: 25, overMin: 30 })
    expect(DEFAULT_SETTINGS.keepAwake).toBe(true)
  })

  it('uses saved numbers that are allowed', () => {
    const s = resolveSettings({
      'break.ideal': 135,
      'timer.over': 35,
      'meal.latest': 345,
      keepAwake: false,
    })
    expect(s.rules.break.ideal).toBe(135)
    expect(s.timer.overMin).toBe(35)
    expect(s.rules.meal.latest).toBe(345)
    expect(s.keepAwake).toBe(false)
  })

  it('ignores a number that is not allowed', () => {
    const s = resolveSettings({
      'break.ideal': 'soon',
      'break.latest': 181,
      'timer.watch': 2.5,
      backWith: -15,
    })
    expect(s.rules.break.ideal).toBe(DEFAULT_RULES.break.ideal)
    expect(s.rules.break.latest).toBe(DEFAULT_RULES.break.latest)
    expect(s.timer.watchMin).toBe(25)
    expect(s.rules.backWith).toBe(DEFAULT_RULES.backWith)
  })

  it('goes back to the defaults when numbers contradict each other', () => {
    const s = resolveSettings({ 'break.earliest': 180, 'break.ideal': 120, 'break.latest': 150 })
    expect(s.rules.break.earliest).toBe(DEFAULT_RULES.break.earliest)
    expect(s.rules.break.latest).toBe(DEFAULT_RULES.break.latest)
    expect(resolveSettings({ 'timer.watch': 40, 'timer.over': 30 }).timer).toEqual({
      watchMin: 25,
      overMin: 30,
    })
  })

  it('makes shifts shorter than a meal needs aim for the middle', () => {
    expect(resolveSettings({ 'meal.minShift': 420 }).rules.break.midShiftBelow).toBe(420)
  })

  it('keeps the screen awake unless told not to', () => {
    expect(resolveSettings({ keepAwake: 'no' }).keepAwake).toBe(true)
  })

  it('every default is itself allowed', () => {
    for (const f of FIELDS) {
      expect(f.default).toBeGreaterThanOrEqual(f.min)
      expect(f.default).toBeLessThanOrEqual(f.max)
      expect((f.default - f.min) % f.step).toBe(0)
    }
  })
})

describe('boundsFor', () => {
  const current = Object.fromEntries(FIELDS.map((f) => [f.id, f.default])) as Record<
    FieldId,
    number
  >
  it('keeps earliest, ideal and latest in order', () => {
    expect(boundsFor('break.earliest', current).max).toBe(current['break.ideal'])
    expect(boundsFor('break.ideal', current)).toMatchObject({
      min: current['break.earliest'],
      max: current['break.latest'],
    })
    expect(boundsFor('break.latest', current).min).toBe(current['break.ideal'])
  })
  it('keeps the watch time under the over time', () => {
    expect(boundsFor('timer.watch', current).max).toBe(29)
    expect(boundsFor('timer.over', current).min).toBe(26)
  })
  it('keeps the shortest gap under the ideal gap', () => {
    expect(boundsFor('gap.minimum', current).max).toBe(current['gap.ideal'])
  })
})

describe('savedValues and lengthText', () => {
  it('reads key and value from each row', () => {
    const row = (id: string, fields: Record<string, unknown>) => ({
      table: 'settings' as const,
      id,
      fields,
      clocks: {},
    })
    expect(savedValues([row('a', { key: 'backWith', value: 45 }), row('b', { value: 1 })])).toEqual(
      { backWith: 45 },
    )
  })
  it('writes lengths as hours and minutes', () => {
    expect([105, 120, 330, 60].map(lengthText)).toEqual(['1:45', '2:00', '5:30', '1:00'])
  })
})

describe('work centers', () => {
  it('start with the usual list, and use a saved list with Fulfillment first', () => {
    expect(resolveSettings({}).centers[0]).toBe('Fulfillment')
    expect(resolveSettings({}).centers).toContain('Specialty › Tech')
    expect(resolveSettings({ workCenters: ['Pharmacy'] }).centers).toEqual([
      'Fulfillment',
      'Pharmacy',
    ])
  })
  it('are not one of the rules, so putting the rules back leaves the list alone', () => {
    expect(SETTING_KEYS).not.toContain('workCenters')
  })
})
describe('tasks and short names', () => {
  it('start with Freight, Space Management and RTS, and use a saved list once there is one', () => {
    expect(resolveSettings({}).tasks).toEqual(['Freight', 'Space Management', 'RTS'])
    expect(resolveSettings({ offTasks: ['RTS', ' rts ', '', 5, 'Pallets'] }).tasks).toEqual([
      'RTS',
      'Pallets',
    ])
    expect(resolveSettings({ offTasks: [] }).tasks).toEqual([])
  })
  it('keep only short names that fit', () => {
    expect(
      resolveSettings({
        shortNames: { 'Space Management': ' Space Mgmt ', Freight: 'x'.repeat(13), RTS: 3 },
      }).shortNames,
    ).toEqual({ 'Space Management': 'Space Mgmt' })
    expect(resolveSettings({ shortNames: ['OPU'] }).shortNames).toEqual({})
  })
})
