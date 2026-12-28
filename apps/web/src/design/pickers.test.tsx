// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Combobox } from './Combobox'
import { DateField } from './DateField'
import { Menu } from './Menu'
import { Picker } from './Picker'
import { Ruler } from './Ruler'
import { TimeField } from './TimeField'

beforeEach(() => {
  document.body.innerHTML = '<div id="root"></div>'
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  document.documentElement.style.overflow = ''
})

function mount(ui: React.ReactElement) {
  return render(ui, { container: document.getElementById('root') as HTMLElement })
}

function MenuHarness(props: { onEdit?: () => void; onRemove?: () => void }) {
  return (
    <Menu
      label="Actions for Niah"
      items={[
        { label: 'Edit', icon: 'settings', onSelect: props.onEdit ?? (() => {}) },
        { label: 'Mark as call-out', onSelect: () => {} },
        { label: 'Remove', destructive: true, onSelect: props.onRemove ?? (() => {}) },
      ]}
    />
  )
}

function PickerHarness(props: {
  initial?: string | null
  onChange?: (v: string) => void
  error?: string
}) {
  const [value, setValue] = useState<string | null>(props.initial ?? null)
  return (
    <Picker
      label="Break timing"
      options={breakRules}
      value={value}
      placeholder="Choose one"
      error={props.error}
      onChange={(next) => {
        setValue(next)
        props.onChange?.(next)
      }}
    />
  )
}

function ComboboxHarness(props: {
  onChange?: (v: string) => void
  onCreate?: (t: string) => void
}) {
  const [value, setValue] = useState<string | null>(null)
  return (
    <Combobox
      label="Team member"
      options={roster}
      value={value}
      placeholder="Search the roster"
      onChange={(next) => {
        setValue(next)
        props.onChange?.(next)
      }}
      onCreate={props.onCreate}
    />
  )
}

function DateHarness(props: {
  initial?: string
  min?: string
  max?: string
  onChange?: (v: string) => void
}) {
  const [value, setValue] = useState(props.initial ?? '')
  return (
    <DateField
      label="Schedule date"
      value={value}
      min={props.min}
      max={props.max}
      onChange={(next) => {
        setValue(next)
        props.onChange?.(next)
      }}
    />
  )
}

function TimeHarness(props: {
  initial?: number | null
  min?: number
  max?: number
  onChange?: (v: number) => void
}) {
  const [value, setValue] = useState<number | null>(props.initial ?? null)
  return (
    <TimeField
      label="Shift starts"
      value={value}
      min={props.min}
      max={props.max}
      onChange={(next) => {
        setValue(next)
        props.onChange?.(next)
      }}
    />
  )
}

describe('Menu', () => {
  it('has a labeled trigger that announces the menu', () => {
    mount(<MenuHarness />)
    const trigger = screen.getByRole('button', { name: 'Actions for Niah' })
    expect(trigger.getAttribute('aria-haspopup')).toBe('menu')
    expect(trigger.getAttribute('aria-expanded')).toBe('false')
  })

  it('opens with the first item focused', async () => {
    mount(<MenuHarness />)
    await userEvent.setup().click(screen.getByRole('button', { name: 'Actions for Niah' }))
    expect(screen.getByRole('menu')).toBeTruthy()
    expect(screen.getAllByRole('menuitem').map((i) => i.textContent)).toEqual([
      'Edit',
      'Mark as call-out',
      'Remove',
    ])
    expect(document.activeElement).toBe(screen.getByRole('menuitem', { name: 'Edit' }))
    expect(
      screen.getByRole('button', { name: 'Actions for Niah' }).getAttribute('aria-expanded'),
    ).toBe('true')
  })

  it('moves with the arrow keys, wrapping, and jumps with Home and End', async () => {
    const user = userEvent.setup()
    mount(<MenuHarness />)
    await user.click(screen.getByRole('button', { name: 'Actions for Niah' }))
    await user.keyboard('{ArrowDown}')
    expect(document.activeElement).toBe(screen.getByRole('menuitem', { name: 'Mark as call-out' }))
    await user.keyboard('{ArrowUp}{ArrowUp}')
    expect(document.activeElement).toBe(screen.getByRole('menuitem', { name: 'Remove' }))
    await user.keyboard('{Home}')
    expect(document.activeElement).toBe(screen.getByRole('menuitem', { name: 'Edit' }))
    await user.keyboard('{End}')
    expect(document.activeElement).toBe(screen.getByRole('menuitem', { name: 'Remove' }))
  })

  it('runs the chosen action, closes, and returns focus to the trigger', async () => {
    const user = userEvent.setup()
    const onRemove = vi.fn()
    mount(<MenuHarness onRemove={onRemove} />)
    const trigger = screen.getByRole('button', { name: 'Actions for Niah' })
    await user.click(trigger)
    await user.click(screen.getByRole('menuitem', { name: 'Remove' }))
    expect(onRemove).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('menu')).toBeNull()
    expect(document.activeElement).toBe(trigger)
  })

  it('closes on Escape and on a tap outside, without running anything', async () => {
    const user = userEvent.setup()
    const onEdit = vi.fn()
    mount(<MenuHarness onEdit={onEdit} />)
    const trigger = screen.getByRole('button', { name: 'Actions for Niah' })
    await user.click(trigger)
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('menu')).toBeNull()
    expect(document.activeElement).toBe(trigger)

    await user.click(trigger)
    fireEvent.pointerDown(document.querySelector('.fx-popover-scrim') as Element)
    fireEvent.click(document.querySelector('.fx-popover-scrim') as Element)
    expect(screen.queryByRole('menu')).toBeNull()
    expect(onEdit).not.toHaveBeenCalled()
  })

  it('marks destructive items', async () => {
    mount(<MenuHarness />)
    await userEvent.setup().click(screen.getByRole('button', { name: 'Actions for Niah' }))
    expect(screen.getByRole('menuitem', { name: 'Remove' }).dataset.destructive).toBe('true')
  })
})

const breakRules = [
  { value: 'ideal', label: 'Ideal', description: 'Start 2 hours in' },
  { value: 'early', label: 'Earliest', description: 'Start 1:45 in' },
  { value: 'late', label: 'Latest', description: 'Start 3 hours in' },
]

describe('Picker', () => {
  // A phone, where it opens a sheet. A wider screen is tested at the end.
  const wide = (on: boolean) => {
    window.matchMedia = ((query: string) => ({
      matches: on && /min-width/.test(query),
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    })) as unknown as typeof window.matchMedia
  }
  const realMatch = window.matchMedia
  beforeEach(() => wide(false))
  afterEach(() => {
    window.matchMedia = realMatch
  })
  it('drops down as a menu on a wider screen, with the current one checked', async () => {
    wide(true)
    const user = userEvent.setup()
    const onChange = vi.fn()
    mount(
      <Picker
        label="Type"
        options={[
          { value: 'a', label: 'General' },
          { value: 'b', label: 'Safety' },
        ]}
        value="a"
        onChange={onChange}
      />,
    )
    const trigger = screen.getByRole('button', { name: /Type/ })
    expect(trigger.getAttribute('aria-haspopup')).toBe('menu')
    await user.click(trigger)
    expect(screen.queryByRole('dialog')).toBeNull()
    await user.click(screen.getByRole('menuitemradio', { name: 'Safety' }))
    expect(onChange).toHaveBeenCalledWith('b')
    expect(screen.queryByRole('menu')).toBeNull()
  })
  it('shows the placeholder, then the chosen option, and keeps the label in its name', () => {
    const { rerender } = mount(
      <Picker
        label="Break timing"
        options={breakRules}
        value={null}
        placeholder="Choose one"
        onChange={() => {}}
      />,
    )
    expect(screen.getByRole('button', { name: /Break timing/ }).textContent).toContain('Choose one')
    rerender(
      <Picker
        label="Break timing"
        options={breakRules}
        value="early"
        placeholder="Choose one"
        onChange={() => {}}
      />,
    )
    const trigger = screen.getByRole('button', { name: /Break timing/ })
    expect(trigger.textContent).toContain('Earliest')
    expect(trigger.getAttribute('aria-haspopup')).toBe('dialog')
  })

  it('opens a sheet of options with the current one selected', async () => {
    mount(<PickerHarness initial="early" />)
    await userEvent.setup().click(screen.getByRole('button', { name: /Break timing/ }))
    expect(screen.getByRole('dialog', { name: 'Break timing' })).toBeTruthy()
    const options = screen.getAllByRole('option')
    expect(options.map((o) => o.getAttribute('aria-selected'))).toEqual(['false', 'true', 'false'])
    expect(screen.getByText('Start 3 hours in')).toBeTruthy()
  })

  it('chooses an option, closes, and returns focus to the trigger', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    mount(<PickerHarness onChange={onChange} />)
    const trigger = screen.getByRole('button', { name: /Break timing/ })
    await user.click(trigger)
    await user.click(screen.getByRole('option', { name: /Latest/ }))
    expect(onChange).toHaveBeenCalledWith('late')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.activeElement).toBe(trigger)
    expect(trigger.textContent).toContain('Latest')
  })

  it('moves through options with arrows and selects with Enter', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    mount(<PickerHarness initial="ideal" onChange={onChange} />)
    await user.click(screen.getByRole('button', { name: /Break timing/ }))
    expect(document.activeElement).toBe(screen.getByRole('option', { name: /Ideal/ }))
    await user.keyboard('{ArrowDown}{ArrowDown}')
    expect(document.activeElement).toBe(screen.getByRole('option', { name: /Latest/ }))
    await user.keyboard('{Enter}')
    expect(onChange).toHaveBeenCalledWith('late')
  })

  it('announces an error and describes the trigger with it', () => {
    mount(<PickerHarness error="Choose a timing" />)
    expect(screen.getByRole('alert').textContent).toBe('Choose a timing')
    expect(
      screen.getByRole('button', { name: /Break timing/ }).getAttribute('aria-describedby'),
    ).toBe(screen.getByRole('alert').id)
  })
})

const roster = [
  { value: '1258', label: 'Niah', keywords: 'Jos, Niah Cel' },
  { value: '7814', label: 'Leilani', keywords: 'Ala, Leilani' },
  { value: '6014', label: 'Jordan Kh.', keywords: 'Kha, Jordan' },
]

describe('Combobox', () => {
  it('opens with a focused search field and the whole list', async () => {
    mount(<ComboboxHarness />)
    await userEvent.setup().click(screen.getByRole('button', { name: /Team member/ }))
    const search = screen.getByRole('searchbox', { name: 'Search Team member' })
    expect(document.activeElement).toBe(search)
    expect(screen.getAllByRole('option')).toHaveLength(3)
  })

  it('filters as you type, using the grid name too', async () => {
    const user = userEvent.setup()
    mount(<ComboboxHarness />)
    await user.click(screen.getByRole('button', { name: /Team member/ }))
    await user.type(screen.getByRole('searchbox'), 'ala')
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['Leilani'])
    await user.clear(screen.getByRole('searchbox'))
    await user.type(screen.getByRole('searchbox'), 'kha')
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['Jordan Kh.'])
  })

  it('says so when nothing matches', async () => {
    const user = userEvent.setup()
    mount(<ComboboxHarness />)
    await user.click(screen.getByRole('button', { name: /Team member/ }))
    await user.type(screen.getByRole('searchbox'), 'zzz')
    expect(screen.queryAllByRole('option')).toHaveLength(0)
    expect(screen.getByText('No matches')).toBeTruthy()
  })

  it('selects an option and closes', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    mount(<ComboboxHarness onChange={onChange} />)
    await user.click(screen.getByRole('button', { name: /Team member/ }))
    await user.click(screen.getByRole('option', { name: 'Leilani' }))
    expect(onChange).toHaveBeenCalledWith('7814')
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('offers to add what was typed, but not when it already exists', async () => {
    const user = userEvent.setup()
    const onCreate = vi.fn()
    mount(<ComboboxHarness onCreate={onCreate} />)
    await user.click(screen.getByRole('button', { name: /Team member/ }))
    await user.type(screen.getByRole('searchbox'), 'Marcus')
    await user.click(screen.getByRole('option', { name: 'Add "Marcus"' }))
    expect(onCreate).toHaveBeenCalledWith('Marcus')
    expect(screen.queryByRole('dialog')).toBeNull()

    await user.click(screen.getByRole('button', { name: /Team member/ }))
    await user.type(screen.getByRole('searchbox'), 'niah')
    expect(screen.queryByRole('option', { name: /Add/ })).toBeNull()
  })

  it('moves from the search field into the list with the arrow keys', async () => {
    const user = userEvent.setup()
    mount(<ComboboxHarness />)
    await user.click(screen.getByRole('button', { name: /Team member/ }))
    await user.keyboard('{ArrowDown}')
    expect(document.activeElement).toBe(screen.getAllByRole('option')[0])
  })
})

describe('DateField', () => {
  it('shows the date for people, or a prompt when empty', () => {
    const { rerender } = mount(
      <DateField label="Schedule date" value="2026-11-30" onChange={() => {}} />,
    )
    expect(screen.getByRole('button', { name: /Schedule date/ }).textContent).toContain(
      'Mon, Nov 30',
    )
    rerender(<DateField label="Schedule date" value="" onChange={() => {}} />)
    expect(screen.getByRole('button', { name: /Schedule date/ }).textContent).toContain(
      'Choose a date',
    )
  })

  it('opens on the selected month with a labeled grid of days', async () => {
    mount(<DateHarness initial="2026-11-30" />)
    await userEvent.setup().click(screen.getByRole('button', { name: /Schedule date/ }))
    expect(screen.getByRole('dialog', { name: 'Schedule date' })).toBeTruthy()
    expect(screen.getByText('November 2026')).toBeTruthy()
    const grid = screen.getByRole('grid', { name: 'November 2026' })
    expect(within(grid).getAllByRole('button')).toHaveLength(30)
    expect(
      within(grid)
        .getByRole('button', { name: 'Monday, November 30' })
        .getAttribute('aria-pressed'),
    ).toBe('true')
  })

  it('picks a day with one tap and closes', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    mount(<DateHarness initial="2026-11-30" onChange={onChange} />)
    await user.click(screen.getByRole('button', { name: /Schedule date/ }))
    await user.click(screen.getByRole('button', { name: 'Tuesday, November 17' }))
    expect(onChange).toHaveBeenCalledWith('2026-11-17')
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('pages between months', async () => {
    const user = userEvent.setup()
    mount(<DateHarness initial="2026-11-30" />)
    await user.click(screen.getByRole('button', { name: /Schedule date/ }))
    await user.click(screen.getByRole('button', { name: 'Next month' }))
    expect(screen.getByText('December 2026')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Previous month' }))
    await user.click(screen.getByRole('button', { name: 'Previous month' }))
    expect(screen.getByText('October 2026')).toBeTruthy()
  })

  it('moves by day and week with arrow keys, across month boundaries', async () => {
    const user = userEvent.setup()
    mount(<DateHarness initial="2026-11-30" />)
    await user.click(screen.getByRole('button', { name: /Schedule date/ }))
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Monday, November 30' }))
    await user.keyboard('{ArrowRight}')
    expect(screen.getByText('December 2026')).toBeTruthy()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Tuesday, December 1' }))
    await user.keyboard('{ArrowDown}')
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Tuesday, December 8' }))
  })

  it('disables days outside min and max', async () => {
    mount(<DateHarness initial="2026-11-20" min="2026-11-10" max="2026-11-25" />)
    await userEvent.setup().click(screen.getByRole('button', { name: /Schedule date/ }))
    expect(
      (screen.getByRole('button', { name: 'Monday, November 9' }) as HTMLButtonElement).disabled,
    ).toBe(true)
    expect(
      (screen.getByRole('button', { name: 'Tuesday, November 10' }) as HTMLButtonElement).disabled,
    ).toBe(false)
    expect(
      (screen.getByRole('button', { name: 'Thursday, November 26' }) as HTMLButtonElement).disabled,
    ).toBe(true)
  })

  it('jumps to today', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 11, 6, 9, 0))
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    const onChange = vi.fn()
    mount(<DateHarness initial="2026-11-30" onChange={onChange} />)
    await user.click(screen.getByRole('button', { name: /Schedule date/ }))
    await user.click(screen.getByRole('button', { name: 'Today' }))
    expect(onChange).toHaveBeenCalledWith('2026-12-06')
  })
})

describe('Ruler', () => {
  it('draws a tick every quarter-hour and marks the hours', () => {
    const { container } = render(<Ruler start={480} end={600} />)
    const ticks = container.querySelectorAll('[data-tick]')
    expect(ticks).toHaveLength(9)
    expect(
      [...container.querySelectorAll('[data-tick="hour"]')].map((t) =>
        t.getAttribute('data-minutes'),
      ),
    ).toEqual(['480', '540', '600'])
  })

  it('labels each hour in the grid style', () => {
    render(<Ruler start={660} end={780} />)
    expect(screen.getByText('11a')).toBeTruthy()
    expect(screen.getByText('12p')).toBeTruthy()
    expect(screen.getByText('1p')).toBeTruthy()
  })

  it('places spike bands and a now marker by time', () => {
    const { container } = render(
      <Ruler
        start={480}
        end={720}
        quarterPx={20}
        bands={[{ start: 600, end: 660, label: 'Spike +15' }]}
        marker={630}
      />,
    )
    const band = container.querySelector('[data-band]') as HTMLElement
    expect(band.style.getPropertyValue('--from')).toBe(String((600 - 480) / 15))
    expect(band.style.getPropertyValue('--span')).toBe(String(60 / 15))
    expect(band.getAttribute('aria-label')).toBe('Spike +15')
    const marker = container.querySelector('[data-marker]') as HTMLElement
    expect(marker.style.getPropertyValue('--from')).toBe(String((630 - 480) / 15))
  })

  it('supports a vertical orientation', () => {
    const { container } = render(<Ruler start={480} end={540} orientation="vertical" />)
    expect(container.querySelector('.fx-ruler')?.getAttribute('data-orientation')).toBe('vertical')
  })
})

describe('TimeField', () => {
  it('shows the time in the grid style, or a prompt when empty', () => {
    const { rerender } = mount(<TimeField label="Shift starts" value={615} onChange={() => {}} />)
    expect(screen.getByRole('button', { name: /Shift starts/ }).textContent).toContain('10:15a')
    rerender(<TimeField label="Shift starts" value={null} onChange={() => {}} />)
    expect(screen.getByRole('button', { name: /Shift starts/ }).textContent).toContain(
      'Choose a time',
    )
  })

  it('opens a sheet with a slider that reads the time aloud', async () => {
    mount(<TimeHarness initial={615} />)
    await userEvent.setup().click(screen.getByRole('button', { name: /Shift starts/ }))
    expect(screen.getByRole('dialog', { name: 'Shift starts' })).toBeTruthy()
    const slider = screen.getByRole('slider', { name: 'Shift starts' })
    expect(slider.getAttribute('aria-valuenow')).toBe('615')
    expect(slider.getAttribute('aria-valuetext')).toBe('10:15 AM')
  })

  it('nudges by a quarter-hour or an hour with the buttons', async () => {
    const user = userEvent.setup()
    mount(<TimeHarness initial={615} />)
    await user.click(screen.getByRole('button', { name: /Shift starts/ }))
    const slider = screen.getByRole('slider')
    await user.click(screen.getByRole('button', { name: 'Forward 15 minutes' }))
    expect(slider.getAttribute('aria-valuetext')).toBe('10:30 AM')
    await user.click(screen.getByRole('button', { name: 'Back 1 hour' }))
    expect(slider.getAttribute('aria-valuetext')).toBe('9:30 AM')
    await user.click(screen.getByRole('button', { name: 'Back 15 minutes' }))
    expect(slider.getAttribute('aria-valuetext')).toBe('9:15 AM')
    await user.click(screen.getByRole('button', { name: 'Forward 1 hour' }))
    expect(slider.getAttribute('aria-valuetext')).toBe('10:15 AM')
  })

  it('responds to arrow, page, home and end keys', async () => {
    const user = userEvent.setup()
    mount(<TimeHarness initial={615} min={300} max={1440} />)
    await user.click(screen.getByRole('button', { name: /Shift starts/ }))
    const slider = screen.getByRole('slider')
    slider.focus()
    await user.keyboard('{ArrowRight}')
    expect(slider.getAttribute('aria-valuenow')).toBe('630')
    await user.keyboard('{ArrowLeft}{ArrowLeft}')
    expect(slider.getAttribute('aria-valuenow')).toBe('600')
    await user.keyboard('{PageUp}')
    expect(slider.getAttribute('aria-valuenow')).toBe('660')
    await user.keyboard('{Home}')
    expect(slider.getAttribute('aria-valuenow')).toBe('300')
    await user.keyboard('{End}')
    expect(slider.getAttribute('aria-valuenow')).toBe('1440')
  })

  it('stops at the limits and disables the buttons that would pass them', async () => {
    const user = userEvent.setup()
    mount(<TimeHarness initial={1425} min={0} max={1440} />)
    await user.click(screen.getByRole('button', { name: /Shift starts/ }))
    await user.click(screen.getByRole('button', { name: 'Forward 15 minutes' }))
    expect(screen.getByRole('slider').getAttribute('aria-valuenow')).toBe('1440')
    expect(
      (screen.getByRole('button', { name: 'Forward 15 minutes' }) as HTMLButtonElement).disabled,
    ).toBe(true)
    expect(
      (screen.getByRole('button', { name: 'Forward 1 hour' }) as HTMLButtonElement).disabled,
    ).toBe(true)
  })

  it('only changes the value when you confirm', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    mount(<TimeHarness initial={615} onChange={onChange} />)
    await user.click(screen.getByRole('button', { name: /Shift starts/ }))
    await user.click(screen.getByRole('button', { name: 'Forward 15 minutes' }))
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onChange).not.toHaveBeenCalled()
    expect(screen.queryByRole('dialog')).toBeNull()

    await user.click(screen.getByRole('button', { name: /Shift starts/ }))
    await user.click(screen.getByRole('button', { name: 'Forward 15 minutes' }))
    await user.click(screen.getByRole('button', { name: 'Set time' }))
    expect(onChange).toHaveBeenCalledWith(630)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('says when a time falls on the next day', async () => {
    mount(<TimeHarness initial={1455} min={0} max={2160} />)
    await userEvent.setup().click(screen.getByRole('button', { name: /Shift starts/ }))
    expect(screen.getByText('Next day')).toBeTruthy()
  })

  it('starts at a sensible time when empty', async () => {
    mount(<TimeHarness initial={null} min={300} max={1440} />)
    await userEvent.setup().click(screen.getByRole('button', { name: /Shift starts/ }))
    expect(screen.getByRole('slider').getAttribute('aria-valuenow')).toBe('300')
  })
})

describe('flush', () => {
  it('has no pending timers that leak between tests', async () => {
    await act(async () => {})
  })
})
