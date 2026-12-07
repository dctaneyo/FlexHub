// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SpikeSheet } from './SpikeSheet'

afterEach(cleanup)
const group = (name: string) => screen.getByRole('radiogroup', { name })
const pick = (groupName: string, option: string) => {
  const radio = Array.from(group(groupName).querySelectorAll('[role="radio"]')).find(
    (el) => el.textContent === option,
  )
  if (!radio) throw new Error(`No "${option}" in ${groupName}`)
  fireEvent.click(radio)
}

function open(spike: { id: string; startMin: number; delta: number } | null = null) {
  const onSave = vi.fn()
  const onRemove = vi.fn()
  render(<SpikeSheet spike={spike} onSave={onSave} onRemove={onRemove} onClose={() => {}} />)
  return { onSave, onRemove }
}

describe('SpikeSheet', () => {
  it('takes an hour and a count and saves: 10a, 15 more', () => {
    const { onSave } = open()
    pick('Start hour', '10a')
    pick('More team members needed', '15')
    fireEvent.click(screen.getByRole('button', { name: 'Save spike' }))
    expect(onSave).toHaveBeenCalledWith(600, 15)
  })
  it('starts on the hour, and takes the minutes when asked', () => {
    const { onSave } = open()
    pick('Start hour', '2p')
    pick('Minutes', ':30')
    pick('More team members needed', '5')
    fireEvent.click(screen.getByRole('button', { name: 'Save spike' }))
    expect(onSave).toHaveBeenCalledWith(14 * 60 + 30, 5)
  })
  it('asks for what is missing instead of saving', () => {
    const { onSave } = open()
    fireEvent.click(screen.getByRole('button', { name: 'Save spike' }))
    expect(screen.getByRole('alert').textContent).toMatch(/hour/)
    pick('Start hour', '9a')
    fireEvent.click(screen.getByRole('button', { name: 'Save spike' }))
    expect(screen.getByRole('alert').textContent).toMatch(/how many/)
    expect(onSave).not.toHaveBeenCalled()
  })
  it('takes any number typed for another count', () => {
    const { onSave } = open()
    pick('Start hour', '11a')
    pick('More team members needed', 'Other')
    fireEvent.click(screen.getByRole('button', { name: 'Save spike' }))
    expect(screen.getByRole('alert').textContent).toMatch(/Type how many/)
    fireEvent.change(screen.getByLabelText('Number needed'), { target: { value: '47' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save spike' }))
    expect(onSave).toHaveBeenCalledWith(660, 47)
  })
  it('shows an existing spike as it is, and can remove it', () => {
    const { onSave, onRemove } = open({ id: 's', startMin: 17 * 60 + 15, delta: 12 })
    expect(group('Start hour').querySelector('[aria-checked="true"]')?.textContent).toBe('5p')
    expect(group('Minutes').querySelector('[aria-checked="true"]')?.textContent).toBe(':15')
    expect(
      group('More team members needed').querySelector('[aria-checked="true"]')?.textContent,
    ).toBe('Other')
    fireEvent.click(screen.getByRole('button', { name: 'Save spike' }))
    expect(onSave).toHaveBeenCalledWith(17 * 60 + 15, 12)
    fireEvent.click(screen.getByRole('button', { name: 'Remove spike' }))
    expect(onRemove).toHaveBeenCalled()
  })
})
