// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Button } from './Button'
import { Checkbox } from './Checkbox'
import { IconButton } from './IconButton'
import { NumberStepper } from './NumberStepper'
import { RadioGroup } from './RadioGroup'
import { Segmented } from './Segmented'
import { Switch } from './Switch'
import { Tag } from './Tag'
import { TextArea } from './TextArea'
import { TextField } from './TextField'

afterEach(cleanup)

describe('Button', () => {
  it('is a plain button that never submits a form by accident', () => {
    render(<Button>Save</Button>)
    const button = screen.getByRole('button', { name: 'Save' })
    expect(button.getAttribute('type')).toBe('button')
    expect(button.dataset.variant).toBe('secondary')
  })

  it('supports every variant and the primary size', () => {
    render(
      <>
        <Button variant="primary" size="primary">
          Generate schedule
        </Button>
        <Button variant="quiet">Cancel</Button>
        <Button variant="destructive">Remove</Button>
      </>,
    )
    const primary = screen.getByRole('button', { name: 'Generate schedule' })
    expect(primary.dataset.variant).toBe('primary')
    expect(primary.dataset.size).toBe('primary')
    expect(screen.getByRole('button', { name: 'Cancel' }).dataset.variant).toBe('quiet')
    expect(screen.getByRole('button', { name: 'Remove' }).dataset.variant).toBe('destructive')
  })

  it('calls onClick, but not when disabled', async () => {
    const user = userEvent.setup()
    const onClick = vi.fn()
    const { rerender } = render(<Button onClick={onClick}>Go</Button>)
    await user.click(screen.getByRole('button', { name: 'Go' }))
    expect(onClick).toHaveBeenCalledTimes(1)

    rerender(
      <Button onClick={onClick} disabled>
        Go
      </Button>,
    )
    await user.click(screen.getByRole('button', { name: 'Go' }))
    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it('shows a leading icon without adding it to the name', () => {
    render(<Button icon="plus">Add team member</Button>)
    expect(screen.getByRole('button', { name: 'Add team member' })).toBeTruthy()
  })
})

describe('IconButton', () => {
  it('is named by its label', () => {
    render(<IconButton icon="close" label="Close" />)
    expect(screen.getByRole('button', { name: 'Close' })).toBeTruthy()
  })

  it('fires onClick', async () => {
    const onClick = vi.fn()
    render(<IconButton icon="plus" label="Add" onClick={onClick} />)
    await userEvent.setup().click(screen.getByRole('button', { name: 'Add' }))
    expect(onClick).toHaveBeenCalledTimes(1)
  })
})

describe('Switch', () => {
  it('exposes switch semantics and its state', () => {
    render(<Switch label="Offline mode" checked={false} onChange={() => {}} />)
    const sw = screen.getByRole('switch', { name: 'Offline mode' })
    expect(sw.getAttribute('aria-checked')).toBe('false')
  })

  it('asks for the opposite value on tap and on Space', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<Switch label="Offline mode" checked={false} onChange={onChange} />)
    // The real button is hidden under the glass; a tap lands on the words or the track.
    await user.click(screen.getByText('Offline mode'))
    expect(onChange).toHaveBeenLastCalledWith(true)
    screen.getByRole('switch').focus()
    await user.keyboard(' ')
    expect(onChange).toHaveBeenCalledTimes(2)
  })

  it('does nothing when disabled', async () => {
    const onChange = vi.fn()
    render(<Switch label="Offline mode" checked disabled onChange={onChange} />)
    await userEvent.setup().click(screen.getByText('Offline mode'))
    expect(onChange).not.toHaveBeenCalled()
  })
})

describe('Checkbox', () => {
  it('exposes checkbox semantics for checked, unchecked and mixed', () => {
    const { rerender } = render(<Checkbox label="Done" checked={false} onChange={() => {}} />)
    expect(screen.getByRole('checkbox', { name: 'Done' }).getAttribute('aria-checked')).toBe(
      'false',
    )
    rerender(<Checkbox label="Done" checked onChange={() => {}} />)
    expect(screen.getByRole('checkbox').getAttribute('aria-checked')).toBe('true')
    rerender(<Checkbox label="Done" checked="mixed" onChange={() => {}} />)
    expect(screen.getByRole('checkbox').getAttribute('aria-checked')).toBe('mixed')
  })

  it('toggles on tap, and a mixed box becomes checked', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    const { rerender } = render(<Checkbox label="Done" checked={false} onChange={onChange} />)
    await user.click(screen.getByRole('checkbox'))
    expect(onChange).toHaveBeenLastCalledWith(true)
    rerender(<Checkbox label="Done" checked onChange={onChange} />)
    await user.click(screen.getByRole('checkbox'))
    expect(onChange).toHaveBeenLastCalledWith(false)
    rerender(<Checkbox label="Done" checked="mixed" onChange={onChange} />)
    await user.click(screen.getByRole('checkbox'))
    expect(onChange).toHaveBeenLastCalledWith(true)
  })

  it('toggles with the Space key', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<Checkbox label="Done" checked={false} onChange={onChange} />)
    await user.tab()
    await user.keyboard(' ')
    expect(onChange).toHaveBeenCalledWith(true)
  })
})

const choices = [
  { value: 'recognition', label: 'Recognition' },
  { value: 'coaching', label: 'Coaching' },
  { value: 'training', label: 'Training' },
]

function Controlled({ initial = 'recognition' }: { initial?: string }) {
  const [value, setValue] = useState(initial)
  return <RadioGroup label="Note type" options={choices} value={value} onChange={setValue} />
}

describe('RadioGroup', () => {
  it('is a labeled radio group with one checked option', () => {
    render(<Controlled initial="coaching" />)
    expect(screen.getByRole('radiogroup', { name: 'Note type' })).toBeTruthy()
    const radios = screen.getAllByRole('radio')
    expect(radios.map((r) => r.getAttribute('aria-checked'))).toEqual(['false', 'true', 'false'])
  })

  it('has one tab stop that sits on the checked option', () => {
    render(<Controlled initial="coaching" />)
    expect(screen.getAllByRole('radio').map((r) => r.getAttribute('tabindex'))).toEqual([
      '-1',
      '0',
      '-1',
    ])
  })

  it('selects on tap', async () => {
    render(<Controlled />)
    await userEvent.setup().click(screen.getByRole('radio', { name: 'Training' }))
    expect(screen.getByRole('radio', { name: 'Training' }).getAttribute('aria-checked')).toBe(
      'true',
    )
  })

  it('moves selection and focus with arrow keys, wrapping at the ends', async () => {
    const user = userEvent.setup()
    render(<Controlled />)
    await user.tab()
    expect(document.activeElement).toBe(screen.getByRole('radio', { name: 'Recognition' }))
    await user.keyboard('{ArrowDown}')
    expect(document.activeElement).toBe(screen.getByRole('radio', { name: 'Coaching' }))
    expect(screen.getByRole('radio', { name: 'Coaching' }).getAttribute('aria-checked')).toBe(
      'true',
    )
    await user.keyboard('{ArrowUp}{ArrowUp}')
    expect(document.activeElement).toBe(screen.getByRole('radio', { name: 'Training' }))
  })

  it('shows an option description when given', () => {
    render(
      <RadioGroup
        label="Break rule"
        options={[{ value: 'a', label: 'Ideal', description: 'Start 2 hours in' }]}
        value="a"
        onChange={() => {}}
      />,
    )
    expect(screen.getByText('Start 2 hours in')).toBeTruthy()
  })
})

describe('Segmented', () => {
  const options = [
    { value: 'run', label: 'Run' },
    { value: 'team', label: 'By team member' },
    { value: 'plan', label: 'Plan' },
  ]

  it('is a labeled radio group of its options', () => {
    render(<Segmented label="Schedule view" options={options} value="run" onChange={() => {}} />)
    expect(screen.getByRole('radiogroup', { name: 'Schedule view' })).toBeTruthy()
    expect(screen.getAllByRole('radio')).toHaveLength(3)
  })

  it('reports taps and arrow-key moves', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<Segmented label="Schedule view" options={options} value="run" onChange={onChange} />)
    await user.click(screen.getByRole('radio', { name: 'Plan' }))
    expect(onChange).toHaveBeenLastCalledWith('plan')
    screen.getByRole('radio', { name: 'Run' }).focus()
    await user.keyboard('{ArrowLeft}')
    expect(onChange).toHaveBeenLastCalledWith('plan')
  })

  it('renders an icon with the label', () => {
    render(
      <Segmented
        label="Mode"
        options={[{ value: 'a', label: 'Light', icon: 'sun' }]}
        value="a"
        onChange={() => {}}
      />,
    )
    expect(document.querySelector('svg[data-icon="sun"]')).toBeTruthy()
  })
})

describe('TextField', () => {
  it('connects the visible label to the input', () => {
    render(<TextField label="Preferred name" value="" onChange={() => {}} />)
    const input = screen.getByLabelText('Preferred name') as HTMLInputElement
    expect(input.tagName).toBe('INPUT')
    expect(input.type).toBe('text')
  })

  it('reports typed text as a string', () => {
    const onChange = vi.fn()
    render(<TextField label="Name" value="" onChange={onChange} />)
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Niah' } })
    expect(onChange).toHaveBeenCalledWith('Niah')
  })

  it('describes the field with its hint', () => {
    render(
      <TextField label="Name" hint="Shown instead of the grid name" value="" onChange={() => {}} />,
    )
    const input = screen.getByLabelText('Name')
    const hint = screen.getByText('Shown instead of the grid name')
    expect(input.getAttribute('aria-describedby')).toContain(hint.id)
  })

  it('flags an error, announces it, and replaces the hint', () => {
    render(
      <TextField label="Name" hint="A hint" error="Enter a name" value="" onChange={() => {}} />,
    )
    const input = screen.getByLabelText('Name')
    expect(input.getAttribute('aria-invalid')).toBe('true')
    expect(screen.getByText('Enter a name').getAttribute('role')).toBe('alert')
    expect(input.getAttribute('aria-describedby')).toContain(screen.getByText('Enter a name').id)
    expect(screen.queryByText('A hint')).toBeNull()
  })

  it('passes input modes and types through for mobile keyboards', () => {
    render(<TextField label="ID" type="tel" inputMode="numeric" value="" onChange={() => {}} />)
    const input = screen.getByLabelText('ID') as HTMLInputElement
    expect(input.type).toBe('tel')
    expect(input.inputMode).toBe('numeric')
  })

  it('can be disabled', () => {
    render(<TextField label="Name" value="x" disabled onChange={() => {}} />)
    expect((screen.getByLabelText('Name') as HTMLInputElement).disabled).toBe(true)
  })
})

describe('TextArea', () => {
  it('connects its label and reports typed text', () => {
    const onChange = vi.fn()
    render(<TextArea label="Observation" rows={4} value="" onChange={onChange} />)
    const area = screen.getByLabelText('Observation') as HTMLTextAreaElement
    expect(area.tagName).toBe('TEXTAREA')
    expect(area.getAttribute('rows')).toBe('4')
    fireEvent.change(area, { target: { value: 'Great pace on carts' } })
    expect(onChange).toHaveBeenCalledWith('Great pace on carts')
  })

  it('announces errors like TextField', () => {
    render(
      <TextArea label="Observation" error="Write something first" value="" onChange={() => {}} />,
    )
    expect(screen.getByLabelText('Observation').getAttribute('aria-invalid')).toBe('true')
    expect(screen.getByRole('alert').textContent).toBe('Write something first')
  })
})

function Stepper(props: { initial?: number; min?: number; max?: number; step?: number }) {
  const [value, setValue] = useState(props.initial ?? 15)
  return (
    <NumberStepper
      label="Extra TMs"
      value={value}
      onChange={setValue}
      min={props.min}
      max={props.max}
      step={props.step}
    />
  )
}

describe('NumberStepper', () => {
  it('is a spinbutton with its range and current value', () => {
    render(<Stepper min={0} max={40} />)
    const spin = screen.getByRole('spinbutton', { name: 'Extra TMs' })
    expect(spin.getAttribute('aria-valuenow')).toBe('15')
    expect(spin.getAttribute('aria-valuemin')).toBe('0')
    expect(spin.getAttribute('aria-valuemax')).toBe('40')
  })

  it('steps with the buttons', async () => {
    const user = userEvent.setup()
    render(<Stepper step={5} />)
    await user.click(screen.getByRole('button', { name: 'Increase Extra TMs' }))
    expect(screen.getByRole('spinbutton').getAttribute('aria-valuenow')).toBe('20')
    await user.click(screen.getByRole('button', { name: 'Decrease Extra TMs' }))
    await user.click(screen.getByRole('button', { name: 'Decrease Extra TMs' }))
    expect(screen.getByRole('spinbutton').getAttribute('aria-valuenow')).toBe('10')
  })

  it('stops at the limits and disables the matching button', async () => {
    const user = userEvent.setup()
    render(<Stepper initial={1} min={0} max={2} />)
    await user.click(screen.getByRole('button', { name: 'Increase Extra TMs' }))
    expect(screen.getByRole('spinbutton').getAttribute('aria-valuenow')).toBe('2')
    expect(
      (screen.getByRole('button', { name: 'Increase Extra TMs' }) as HTMLButtonElement).disabled,
    ).toBe(true)
    await user.click(screen.getByRole('button', { name: 'Decrease Extra TMs' }))
    await user.click(screen.getByRole('button', { name: 'Decrease Extra TMs' }))
    expect(screen.getByRole('spinbutton').getAttribute('aria-valuenow')).toBe('0')
    expect(
      (screen.getByRole('button', { name: 'Decrease Extra TMs' }) as HTMLButtonElement).disabled,
    ).toBe(true)
  })

  it('responds to arrow, page, home and end keys', async () => {
    const user = userEvent.setup()
    render(<Stepper initial={10} min={0} max={50} step={1} />)
    screen.getByRole('spinbutton').focus()
    await user.keyboard('{ArrowUp}')
    expect(screen.getByRole('spinbutton').getAttribute('aria-valuenow')).toBe('11')
    await user.keyboard('{ArrowDown}{ArrowDown}')
    expect(screen.getByRole('spinbutton').getAttribute('aria-valuenow')).toBe('9')
    await user.keyboard('{PageUp}')
    expect(screen.getByRole('spinbutton').getAttribute('aria-valuenow')).toBe('19')
    await user.keyboard('{End}')
    expect(screen.getByRole('spinbutton').getAttribute('aria-valuenow')).toBe('50')
    await user.keyboard('{Home}')
    expect(screen.getByRole('spinbutton').getAttribute('aria-valuenow')).toBe('0')
  })

  it('shows the value in the data face', () => {
    render(<Stepper initial={7} />)
    expect(screen.getByRole('spinbutton').textContent).toBe('7')
  })
})

describe('Tag', () => {
  it('shows its text with a neutral tone by default', () => {
    render(<Tag>Recognition</Tag>)
    const tag = screen.getByText('Recognition')
    expect(tag.dataset.tone).toBe('neutral')
  })

  it('supports the status tones', () => {
    render(
      <>
        <Tag tone="accent">Pinned</Tag>
        <Tag tone="watch">25+</Tag>
        <Tag tone="over">Over</Tag>
      </>,
    )
    expect(screen.getByText('Pinned').dataset.tone).toBe('accent')
    expect(screen.getByText('25+').dataset.tone).toBe('watch')
    expect(screen.getByText('Over').dataset.tone).toBe('over')
  })
})
