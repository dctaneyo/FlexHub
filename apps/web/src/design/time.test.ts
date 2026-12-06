import { describe, expect, it } from 'vitest'
import {
  clampTime,
  formatHourShort,
  formatTime,
  formatTimeLong,
  QUARTER,
  scrollForTime,
  snapToQuarter,
  timeFromScroll,
} from './time'

describe('snapToQuarter', () => {
  it('rounds to the nearest quarter-hour', () => {
    expect(snapToQuarter(0)).toBe(0)
    expect(snapToQuarter(7)).toBe(0)
    expect(snapToQuarter(8)).toBe(15)
    expect(snapToQuarter(607)).toBe(600)
    expect(snapToQuarter(608)).toBe(615)
    expect(snapToQuarter(615)).toBe(615)
  })

  it('works past midnight', () => {
    expect(snapToQuarter(1447)).toBe(1440)
    expect(snapToQuarter(1448)).toBe(1455)
  })

  it('exports the quarter size', () => {
    expect(QUARTER).toBe(15)
  })
})

describe('formatTime', () => {
  it('uses the short grid style: 10:15a, 12:00p, 9:30p', () => {
    expect(formatTime(615)).toBe('10:15a')
    expect(formatTime(720)).toBe('12:00p')
    expect(formatTime(735)).toBe('12:15p')
    expect(formatTime(780)).toBe('1:00p')
    expect(formatTime(1290)).toBe('9:30p')
    expect(formatTime(1425)).toBe('11:45p')
  })

  it('shows midnight as 12:00a', () => {
    expect(formatTime(0)).toBe('12:00a')
    expect(formatTime(60)).toBe('1:00a')
    expect(formatTime(5)).toBe('12:05a')
  })

  it('wraps times past midnight onto the next clock day', () => {
    expect(formatTime(1440)).toBe('12:00a')
    expect(formatTime(1455)).toBe('12:15a')
    expect(formatTime(1560)).toBe('2:00a')
  })
})

describe('formatHourShort', () => {
  it('labels hour ticks compactly', () => {
    expect(formatHourShort(660)).toBe('11a')
    expect(formatHourShort(720)).toBe('12p')
    expect(formatHourShort(780)).toBe('1p')
    expect(formatHourShort(0)).toBe('12a')
    expect(formatHourShort(1440)).toBe('12a')
  })
})

describe('formatTimeLong', () => {
  it('spells out AM and PM for screen readers', () => {
    expect(formatTimeLong(615)).toBe('10:15 AM')
    expect(formatTimeLong(735)).toBe('12:15 PM')
    expect(formatTimeLong(0)).toBe('12:00 AM')
    expect(formatTimeLong(1455)).toBe('12:15 AM, next day')
  })
})

describe('clampTime', () => {
  it('keeps a time inside a range', () => {
    expect(clampTime(100, 180, 600)).toBe(180)
    expect(clampTime(700, 180, 600)).toBe(600)
    expect(clampTime(300, 180, 600)).toBe(300)
  })
})

describe('scrub math', () => {
  const quarterPx = 28

  it('maps scroll distance to a quarter-hour from the start of the range', () => {
    expect(timeFromScroll(0, quarterPx, 480)).toBe(480)
    expect(timeFromScroll(28, quarterPx, 480)).toBe(495)
    expect(timeFromScroll(28 * 4, quarterPx, 480)).toBe(540)
  })

  it('snaps in-between positions to the nearest tick', () => {
    expect(timeFromScroll(13, quarterPx, 480)).toBe(480)
    expect(timeFromScroll(15, quarterPx, 480)).toBe(495)
  })

  it('is the inverse of scrollForTime for every quarter in a day', () => {
    for (let minutes = 0; minutes <= 1425; minutes += 15) {
      expect(timeFromScroll(scrollForTime(minutes, quarterPx, 0), quarterPx, 0)).toBe(minutes)
    }
  })

  it('never goes below the start of the range', () => {
    expect(timeFromScroll(-40, quarterPx, 480)).toBe(480)
  })
})
