// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { cx } from './cx'
import { Icon } from './Icon'
import { iconNames } from './icons'
import { Rule } from './Rule'
import { Stack } from './Stack'
import { Text } from './Text'

afterEach(cleanup)

describe('cx', () => {
  it('joins truthy class names and drops the rest', () => {
    expect(cx('a', false, null, undefined, 'b', '')).toBe('a b')
  })
})

describe('Text', () => {
  it('renders a paragraph in the body style by default', () => {
    render(<Text>Hello</Text>)
    const el = screen.getByText('Hello')
    expect(el.tagName).toBe('P')
    expect(el.dataset.variant).toBe('body')
    expect(el.dataset.tone).toBe('ink')
  })

  it('renders the requested element, variant and tone', () => {
    render(
      <Text as="h2" variant="title2" tone="graphite">
        Schedule
      </Text>,
    )
    const el = screen.getByRole('heading', { level: 2, name: 'Schedule' })
    expect(el.dataset.variant).toBe('title2')
    expect(el.dataset.tone).toBe('graphite')
  })

  it('marks data text so times and IDs use the tabular face', () => {
    render(
      <Text as="span" data>
        10:15a
      </Text>,
    )
    expect(screen.getByText('10:15a').dataset.data).toBe('true')
  })

  it('merges a custom class name', () => {
    render(<Text className="extra">x</Text>)
    expect(screen.getByText('x').className).toContain('fx-text')
    expect(screen.getByText('x').className).toContain('extra')
  })
})

describe('Stack', () => {
  it('lays out a column by default with the chosen gap token', () => {
    render(
      <Stack gap="4" data-testid="s">
        <span>a</span>
      </Stack>,
    )
    const el = screen.getByTestId('s')
    expect(el.dataset.direction).toBe('column')
    expect(el.style.getPropertyValue('--gap')).toBe('var(--space-4)')
  })

  it('supports rows, alignment, wrapping and semantic elements', () => {
    render(
      <Stack as="ul" direction="row" align="center" justify="between" wrap data-testid="s">
        <li>a</li>
      </Stack>,
    )
    const el = screen.getByTestId('s')
    expect(el.tagName).toBe('UL')
    expect(el.dataset.direction).toBe('row')
    expect(el.dataset.align).toBe('center')
    expect(el.dataset.justify).toBe('between')
    expect(el.dataset.wrap).toBe('true')
  })
})

describe('Rule', () => {
  it('is a horizontal separator by default', () => {
    render(<Rule />)
    const el = screen.getByRole('separator')
    expect(el.dataset.orientation).toBe('horizontal')
  })

  it('can be vertical and says so to assistive tech', () => {
    render(<Rule orientation="vertical" />)
    expect(screen.getByRole('separator').getAttribute('aria-orientation')).toBe('vertical')
  })
})

describe('Icon', () => {
  it('is hidden from assistive tech when decorative', () => {
    const { container } = render(<Icon name="check" />)
    const svg = container.querySelector('svg')
    expect(svg?.getAttribute('aria-hidden')).toBe('true')
    expect(svg?.getAttribute('role')).toBeNull()
  })

  it('is announced when it carries a label', () => {
    render(<Icon name="offline" label="Offline" />)
    expect(screen.getByRole('img', { name: 'Offline' })).toBeTruthy()
  })

  it('uses the 24px grid and the shared size tokens', () => {
    const { container } = render(<Icon name="plus" size="lg" />)
    const svg = container.querySelector('svg')
    expect(svg?.getAttribute('viewBox')).toBe('0 0 24 24')
    expect(svg?.dataset.size).toBe('lg')
  })

  it('draws every icon in the set', () => {
    expect(iconNames.length).toBeGreaterThanOrEqual(19)
    for (const name of iconNames) {
      const { container, unmount } = render(<Icon name={name} />)
      const shapes = container.querySelectorAll('path, circle, rect, line')
      expect(shapes.length, `icon "${name}" draws nothing`).toBeGreaterThan(0)
      unmount()
    }
  })

  it('keeps every path inside the 24px viewBox padding', () => {
    for (const name of iconNames) {
      const { container, unmount } = render(<Icon name={name} />)
      for (const el of container.querySelectorAll('path')) {
        const numbers = (el.getAttribute('d') ?? '').match(/-?\d*\.?\d+/g) ?? []
        // Absolute coordinates can't exceed the viewBox. Relative ones are checked visually.
        expect(
          numbers.every((n) => Math.abs(Number(n)) <= 24),
          `${name}: ${el.getAttribute('d')}`,
        ).toBe(true)
      }
      unmount()
    }
  })
})
