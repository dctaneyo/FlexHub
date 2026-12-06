// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ToastProvider, useToast } from '../design/Toast'
import { AppShell } from './AppShell'
import { EmptyState } from './EmptyState'
import { RouterProvider } from './router'
import { SyncStatus } from './SyncStatus'

beforeEach(() => {
  document.body.innerHTML = '<div id="root"></div>'
  window.history.replaceState(null, '', '/team')
})
afterEach(() => {
  cleanup()
  document.documentElement.style.overflow = ''
})

function mount(ui: React.ReactElement) {
  return render(
    <RouterProvider>
      <ToastProvider>{ui}</ToastProvider>
    </RouterProvider>,
    { container: document.getElementById('root') as HTMLElement },
  )
}

describe('SyncStatus', () => {
  it('says when everything is saved on the server', () => {
    render(<SyncStatus state="connected" />)
    expect(screen.getByRole('status').textContent).toBe('Synced')
  })

  it('says it is connecting', () => {
    render(<SyncStatus state="connecting" />)
    expect(screen.getByRole('status').textContent).toBe('Connecting')
  })

  it('says offline, and how many changes are waiting', () => {
    const { rerender } = render(<SyncStatus state="offline" />)
    expect(screen.getByRole('status').textContent).toBe('Offline')
    rerender(<SyncStatus state="offline" pending={1} />)
    expect(screen.getByRole('status').textContent).toBe('Offline, 1 change waiting')
    rerender(<SyncStatus state="offline" pending={3} />)
    expect(screen.getByRole('status').textContent).toBe('Offline, 3 changes waiting')
  })

  it('says it is sending changes when connected with some waiting', () => {
    render(<SyncStatus state="connected" pending={2} />)
    expect(screen.getByRole('status').textContent).toBe('Sending 2 changes')
  })

  it('shows the offline icon only when offline', () => {
    const { container, rerender } = render(<SyncStatus state="connected" />)
    expect(container.querySelector('[data-icon="offline"]')).toBeNull()
    rerender(<SyncStatus state="offline" />)
    expect(container.querySelector('[data-icon="offline"]')).toBeTruthy()
  })
})

describe('EmptyState', () => {
  it('shows a title and a message that says what to do', () => {
    render(<EmptyState icon="team" title="No team added yet" message="Import today's grid." />)
    expect(screen.getByRole('heading', { name: 'No team added yet' })).toBeTruthy()
    expect(screen.getByText("Import today's grid.")).toBeTruthy()
  })

  it('offers an action when there is one', async () => {
    const onClick = vi.fn()
    render(
      <EmptyState
        icon="team"
        title="No team added yet"
        message="m"
        action={{ label: 'Add team member', onClick }}
      />,
    )
    await userEvent.setup().click(screen.getByRole('button', { name: 'Add team member' }))
    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it('has no button when there is no action', () => {
    render(<EmptyState icon="notes" title="No notes today" message="m" />)
    expect(screen.queryByRole('button')).toBeNull()
  })
})

describe('AppShell', () => {
  it('has a main navigation with the four tabs', () => {
    mount(
      <AppShell status="connected">
        <p>content</p>
      </AppShell>,
    )
    const nav = screen.getByRole('navigation', { name: 'Main' })
    expect(
      within(nav)
        .getAllByRole('link')
        .map((l) => l.textContent),
    ).toEqual(['Schedule', 'Batches', 'Notes', 'Team'])
  })

  it('marks the current tab and titles the screen with it', () => {
    mount(
      <AppShell status="connected">
        <p>content</p>
      </AppShell>,
    )
    const nav = screen.getByRole('navigation', { name: 'Main' })
    expect(within(nav).getByRole('link', { name: 'Team' }).getAttribute('aria-current')).toBe(
      'page',
    )
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Team')
  })

  it('switches screens when a tab is tapped', async () => {
    mount(
      <AppShell status="connected">
        <p>content</p>
      </AppShell>,
    )
    await userEvent.setup().click(screen.getByRole('link', { name: 'Notes' }))
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Notes')
    expect(screen.getByRole('link', { name: 'Notes' }).getAttribute('aria-current')).toBe('page')
    expect(screen.getByRole('link', { name: 'Team' }).getAttribute('aria-current')).toBeNull()
    expect(window.location.pathname).toBe('/notes')
  })

  it('renders its content in the main landmark', () => {
    mount(
      <AppShell status="connected">
        <p>content</p>
      </AppShell>,
    )
    expect(within(screen.getByRole('main')).getByText('content')).toBeTruthy()
  })

  it('lets keyboard users skip straight to the content', () => {
    mount(
      <AppShell status="connected">
        <p>content</p>
      </AppShell>,
    )
    const skip = screen.getByRole('link', { name: 'Skip to content' })
    expect(skip.getAttribute('href')).toBe('#main')
    expect(screen.getByRole('main').id).toBe('main')
  })

  it('shows the sync status in the header', () => {
    mount(
      <AppShell status="offline" pending={2}>
        <p>content</p>
      </AppShell>,
    )
    expect(within(screen.getByRole('banner')).getByRole('status').textContent).toBe(
      'Offline, 2 changes waiting',
    )
  })

  it('opens settings with the appearance choice and applies it', async () => {
    const user = userEvent.setup()
    mount(
      <AppShell status="connected">
        <p>content</p>
      </AppShell>,
    )
    await user.click(screen.getByRole('button', { name: 'Settings' }))
    const dialog = screen.getByRole('dialog', { name: 'Settings' })
    expect(within(dialog).getByRole('radiogroup', { name: 'Appearance' })).toBeTruthy()
    await user.click(within(dialog).getByRole('radio', { name: 'Dark' }))
    expect(document.documentElement.dataset.theme).toBe('dark')
    document.documentElement.removeAttribute('data-theme')
  })

  it('does not mark any tab current on a page outside the tabs', () => {
    window.history.replaceState(null, '', '/nope')
    mount(
      <AppShell status="connected">
        <p>content</p>
      </AppShell>,
    )
    const nav = screen.getByRole('navigation', { name: 'Main' })
    for (const link of within(nav).getAllByRole('link')) {
      expect(link.getAttribute('aria-current')).toBeNull()
    }
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('FlexHub')
  })
})

function Trigger() {
  const { toast } = useToast()
  return (
    <button
      type="button"
      onClick={() =>
        toast({ message: 'A new version is ready', actionLabel: 'Reload', persistent: true })
      }
    >
      show
    </button>
  )
}

describe('AppShell sign out', () => {
  it('offers sign out in Settings when the app can sign out', async () => {
    const user = userEvent.setup()
    const onSignOut = vi.fn()
    mount(
      <AppShell status="connected" onSignOut={onSignOut}>
        <p>content</p>
      </AppShell>,
    )
    await user.click(screen.getByRole('button', { name: 'Settings' }))
    await user.click(
      within(screen.getByRole('dialog', { name: 'Settings' })).getByRole('button', {
        name: 'Sign out',
      }),
    )
    expect(onSignOut).toHaveBeenCalledTimes(1)
  })

  it('has no sign out when nothing can sign out', async () => {
    const user = userEvent.setup()
    mount(
      <AppShell status="connected">
        <p>content</p>
      </AppShell>,
    )
    await user.click(screen.getByRole('button', { name: 'Settings' }))
    expect(
      within(screen.getByRole('dialog', { name: 'Settings' })).queryByRole('button', {
        name: 'Sign out',
      }),
    ).toBeNull()
  })
})

describe('Toast persistence', () => {
  it('a persistent toast stays until its action is used', async () => {
    vi.useFakeTimers()
    mount(<Trigger />)
    act(() => {
      fireEvent.click(screen.getByRole('button', { name: 'show' }))
    })
    act(() => {
      vi.advanceTimersByTime(120_000)
    })
    expect(screen.getByText('A new version is ready')).toBeTruthy()
    vi.useRealTimers()
  })
})
