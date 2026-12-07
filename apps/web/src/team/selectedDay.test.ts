import { describe, expect, it } from 'vitest'
import { rollover, STALE_AFTER_MS } from './selectedDay'

const today = '2026-12-07'
describe('rollover', () => {
  it('follows today: when the date changes the day moves on', () => {
    expect(rollover({ selected: '2026-12-06', chosen: false }, today)).toEqual({
      selected: today,
      chosen: false,
    })
  })
  it('keeps a day that was picked on purpose', () => {
    const picked = { selected: '2026-12-09', chosen: true }
    expect(rollover(picked, today)).toBe(picked)
    expect(rollover(picked, today, STALE_AFTER_MS - 1)).toBe(picked)
  })
  it('drops a picked day once the app has been away too long', () => {
    expect(rollover({ selected: '2026-12-09', chosen: true }, today, STALE_AFTER_MS)).toEqual({
      selected: today,
      chosen: false,
    })
  })
  it('treats picking today as following it again', () => {
    expect(rollover({ selected: today, chosen: true }, today)).toEqual({
      selected: today,
      chosen: false,
    })
  })
})
