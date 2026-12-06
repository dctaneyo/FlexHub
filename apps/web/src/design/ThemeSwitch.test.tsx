// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ThemeSwitch } from './ThemeSwitch'

afterEach(cleanup)

describe('ThemeSwitch', () => {
  it('is a radio group with Auto, Light and Dark', () => {
    render(<ThemeSwitch value="auto" onChange={() => {}} />)
    expect(screen.getByRole('radiogroup', { name: 'Appearance' })).toBeTruthy()
    expect(screen.getAllByRole('radio').map((r) => r.textContent)).toEqual([
      'Auto',
      'Light',
      'Dark',
    ])
  })

  it('marks only the current value as checked and focusable', () => {
    render(<ThemeSwitch value="light" onChange={() => {}} />)
    const [auto, light, dark] = screen.getAllByRole('radio')
    expect(light?.getAttribute('aria-checked')).toBe('true')
    expect(auto?.getAttribute('aria-checked')).toBe('false')
    expect(dark?.getAttribute('aria-checked')).toBe('false')
    expect(light?.getAttribute('tabindex')).toBe('0')
    expect(auto?.getAttribute('tabindex')).toBe('-1')
  })

  it('can fill the width it is given, in equal parts', () => {
    render(<ThemeSwitch value="auto" onChange={() => {}} fullWidth />)
    expect(screen.getByRole('radiogroup', { name: 'Appearance' }).dataset.full).toBe('true')
  })

  it('reports a tap on an option', () => {
    const onChange = vi.fn()
    render(<ThemeSwitch value="auto" onChange={onChange} />)
    fireEvent.click(screen.getByRole('radio', { name: 'Dark' }))
    expect(onChange).toHaveBeenCalledWith('dark')
  })

  it('moves the selection with the arrow keys and wraps around', () => {
    const onChange = vi.fn()
    render(<ThemeSwitch value="dark" onChange={onChange} />)
    const dark = screen.getByRole('radio', { name: 'Dark' })
    fireEvent.keyDown(dark, { key: 'ArrowRight' })
    expect(onChange).toHaveBeenLastCalledWith('auto')
    fireEvent.keyDown(dark, { key: 'ArrowLeft' })
    expect(onChange).toHaveBeenLastCalledWith('light')
  })
})
