// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Link, normalizePath, RouterProvider, TABS, tabFor, useRouter } from './router'

function Where() {
  const { path } = useRouter()
  return <output data-testid="path">{path}</output>
}

function Go({ to, replace }: { to: string; replace?: boolean }) {
  const { navigate } = useRouter()
  return (
    <button type="button" onClick={() => navigate(to, { replace })}>
      go {to}
    </button>
  )
}

beforeEach(() => {
  window.history.replaceState(null, '', '/team')
})
afterEach(cleanup)

describe('normalizePath', () => {
  it('drops trailing slashes, queries and hashes', () => {
    expect(normalizePath('/team/')).toBe('/team')
    expect(normalizePath('/team?x=1')).toBe('/team')
    expect(normalizePath('/team#top')).toBe('/team')
    expect(normalizePath('')).toBe('/')
    expect(normalizePath('/')).toBe('/')
  })
})

describe('tabs', () => {
  it('lists the four screens in the order they appear', () => {
    expect(TABS.map((t) => t.label)).toEqual(['Schedule', 'Batches', 'Notes', 'Team'])
  })

  it('finds the tab for a path, including paths below it', () => {
    expect(tabFor('/notes')?.label).toBe('Notes')
    expect(tabFor('/schedule/2026-11-30')?.label).toBe('Schedule')
    expect(tabFor('/system')).toBeNull()
    expect(tabFor('/nope')).toBeNull()
  })

  it('does not treat a longer word as a match', () => {
    expect(tabFor('/teamwork')).toBeNull()
  })
})

describe('RouterProvider', () => {
  it('starts from the address in the browser', () => {
    render(
      <RouterProvider>
        <Where />
      </RouterProvider>,
    )
    expect(screen.getByTestId('path').textContent).toBe('/team')
  })

  it('navigates, updating both the page and the address bar', () => {
    render(
      <RouterProvider>
        <Where />
        <Go to="/notes" />
      </RouterProvider>,
    )
    const before = window.history.length
    fireEvent.click(screen.getByRole('button', { name: 'go /notes' }))
    expect(screen.getByTestId('path').textContent).toBe('/notes')
    expect(window.location.pathname).toBe('/notes')
    expect(window.history.length).toBe(before + 1)
  })

  it('can replace the current entry instead of adding one', () => {
    render(
      <RouterProvider>
        <Where />
        <Go to="/schedule" replace />
      </RouterProvider>,
    )
    const before = window.history.length
    fireEvent.click(screen.getByRole('button', { name: 'go /schedule' }))
    expect(window.location.pathname).toBe('/schedule')
    expect(window.history.length).toBe(before)
  })

  it('follows the browser back button', () => {
    render(
      <RouterProvider>
        <Where />
      </RouterProvider>,
    )
    act(() => {
      window.history.pushState(null, '', '/batches')
      window.dispatchEvent(new PopStateEvent('popstate'))
    })
    expect(screen.getByTestId('path').textContent).toBe('/batches')
  })
})

describe('Link', () => {
  it('is a real link that navigates without reloading', () => {
    render(
      <RouterProvider>
        <Where />
        <Link href="/batches">Batches</Link>
      </RouterProvider>,
    )
    const link = screen.getByRole('link', { name: 'Batches' })
    expect(link.getAttribute('href')).toBe('/batches')
    const notPrevented = fireEvent.click(link)
    expect(notPrevented).toBe(false) // the router took the click
    expect(screen.getByTestId('path').textContent).toBe('/batches')
  })

  it('leaves modified clicks to the browser so "open in new tab" still works', () => {
    render(
      <RouterProvider>
        <Where />
        <Link href="/batches">Batches</Link>
      </RouterProvider>,
    )
    const link = screen.getByRole('link', { name: 'Batches' })
    const notPrevented = fireEvent.click(link, { ctrlKey: true })
    expect(notPrevented).toBe(true)
    expect(screen.getByTestId('path').textContent).toBe('/team')
  })

  it('marks itself as the current page', () => {
    render(
      <RouterProvider>
        <Link href="/team">Team</Link>
        <Link href="/notes">Notes</Link>
      </RouterProvider>,
    )
    expect(screen.getByRole('link', { name: 'Team' }).getAttribute('aria-current')).toBe('page')
    expect(screen.getByRole('link', { name: 'Notes' }).getAttribute('aria-current')).toBeNull()
  })
})
