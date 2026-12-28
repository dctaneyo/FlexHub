// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Button } from './Button'
import { ConfirmDialog } from './ConfirmDialog'
import { Sheet } from './Sheet'
import { ToastProvider, useToast } from './Toast'

beforeEach(() => {
  document.body.innerHTML = '<div id="root"></div>'
})

afterEach(() => {
  cleanup()
  document.documentElement.style.overflow = ''
})

function SheetHarness({ onClose = () => {} }: { onClose?: () => void }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button onClick={() => setOpen(true)}>Open sheet</Button>
      <Sheet
        open={open}
        title="Edit team member"
        onClose={() => {
          onClose()
          setOpen(false)
        }}
        footer={<Button variant="primary">Save</Button>}
      >
        <Button>First</Button>
        <Button>Second</Button>
      </Sheet>
    </>
  )
}

function mountInRoot(ui: React.ReactElement) {
  const root = document.getElementById('root') as HTMLElement
  return render(ui, { container: root })
}

function ConfirmHarness(props: {
  onConfirm?: () => void
  onCancel?: () => void
  destructive?: boolean
}) {
  return (
    <ConfirmDialog
      open
      title="Remove Niah from the roster?"
      message="Their break and meal come off the schedule."
      confirmLabel="Remove"
      destructive={props.destructive}
      onConfirm={props.onConfirm ?? (() => {})}
      onCancel={props.onCancel ?? (() => {})}
    />
  )
}

describe('Sheet', () => {
  it('renders nothing while closed', () => {
    mountInRoot(
      <Sheet open={false} title="Edit" onClose={() => {}}>
        x
      </Sheet>,
    )
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('opens as a modal dialog named by its title', async () => {
    mountInRoot(<SheetHarness />)
    await userEvent.setup().click(screen.getByRole('button', { name: 'Open sheet' }))
    const dialog = screen.getByRole('dialog', { name: 'Edit team member' })
    expect(dialog.getAttribute('aria-modal')).toBe('true')
  })

  it('moves focus into the sheet and returns it to the opener on close', async () => {
    const user = userEvent.setup()
    mountInRoot(<SheetHarness />)
    const opener = screen.getByRole('button', { name: 'Open sheet' })
    opener.focus()
    await user.click(opener)
    const dialog = screen.getByRole('dialog')
    expect(dialog.contains(document.activeElement)).toBe(true)
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.activeElement).toBe(opener)
  })

  it('closes with the close button, the grab handle, and a tap on the scrim', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    mountInRoot(<SheetHarness onClose={onClose} />)
    // Both are named Close; the screen size decides which one shows (the handle on a phone).
    await user.click(screen.getByRole('button', { name: 'Open sheet' }))
    await user.click(document.querySelector('.fx-sheet__close') as Element)
    expect(onClose).toHaveBeenCalledTimes(1)

    await user.click(screen.getByRole('button', { name: 'Open sheet' }))
    await user.click(document.querySelector('.fx-sheet__grab') as Element)
    expect(onClose).toHaveBeenCalledTimes(2)

    await user.click(screen.getByRole('button', { name: 'Open sheet' }))
    fireEvent.pointerDown(document.querySelector('.fx-scrim') as Element)
    fireEvent.click(document.querySelector('.fx-scrim') as Element)
    expect(onClose).toHaveBeenCalledTimes(3)
  })

  it('keeps Tab inside the sheet, wrapping at both ends', async () => {
    const user = userEvent.setup()
    mountInRoot(<SheetHarness />)
    await user.click(screen.getByRole('button', { name: 'Open sheet' }))
    const dialog = screen.getByRole('dialog')
    const stops = [...dialog.querySelectorAll<HTMLElement>('button')]
    expect(stops.length).toBeGreaterThanOrEqual(4)
    stops[stops.length - 1]?.focus()
    await user.tab()
    expect(document.activeElement).toBe(stops[0])
    await user.tab({ shift: true })
    expect(document.activeElement).toBe(stops[stops.length - 1])
  })

  it('locks page scroll and hides the page from assistive tech while open', async () => {
    const user = userEvent.setup()
    mountInRoot(<SheetHarness />)
    await user.click(screen.getByRole('button', { name: 'Open sheet' }))
    expect(document.documentElement.style.overflow).toBe('hidden')
    expect(document.getElementById('root')?.hasAttribute('inert')).toBe(true)
    await user.keyboard('{Escape}')
    expect(document.documentElement.style.overflow).toBe('')
    expect(document.getElementById('root')?.hasAttribute('inert')).toBe(false)
  })

  it('shows its footer', async () => {
    mountInRoot(<SheetHarness />)
    await userEvent.setup().click(screen.getByRole('button', { name: 'Open sheet' }))
    expect(screen.getByRole('button', { name: 'Save' })).toBeTruthy()
  })
})

describe('ConfirmDialog', () => {
  it('is an alert dialog with its message', () => {
    mountInRoot(<ConfirmHarness />)
    const dialog = screen.getByRole('alertdialog', { name: 'Remove Niah from the roster?' })
    expect(dialog.getAttribute('aria-describedby')).toBeTruthy()
    expect(screen.getByText('Their break and meal come off the schedule.')).toBeTruthy()
  })

  it('starts on Cancel so a stray tap cannot confirm', () => {
    mountInRoot(<ConfirmHarness destructive />)
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Cancel' }))
  })

  it('confirms and cancels', async () => {
    const user = userEvent.setup()
    const onConfirm = vi.fn()
    const onCancel = vi.fn()
    mountInRoot(<ConfirmHarness onConfirm={onConfirm} onCancel={onCancel} destructive />)
    await user.click(screen.getByRole('button', { name: 'Remove' }))
    expect(onConfirm).toHaveBeenCalledTimes(1)
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onCancel).toHaveBeenCalledTimes(1)
  })

  it('cancels on Escape', async () => {
    const onCancel = vi.fn()
    mountInRoot(<ConfirmHarness onCancel={onCancel} />)
    await userEvent.setup().keyboard('{Escape}')
    expect(onCancel).toHaveBeenCalledTimes(1)
  })

  it('styles the confirm button as destructive when asked', () => {
    mountInRoot(<ConfirmHarness destructive />)
    expect(screen.getByRole('button', { name: 'Remove' }).dataset.variant).toBe('destructive')
  })

  it('only the top dialog reacts when opened over a sheet', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    const onCancel = vi.fn()
    mountInRoot(
      <>
        <Sheet open title="Edit" onClose={onClose}>
          <Button>Inside</Button>
        </Sheet>
        <ConfirmDialog
          open
          title="Sure?"
          message="m"
          confirmLabel="Yes"
          onConfirm={() => {}}
          onCancel={onCancel}
        />
      </>,
    )
    await user.keyboard('{Escape}')
    expect(onCancel).toHaveBeenCalledTimes(1)
    expect(onClose).not.toHaveBeenCalled()
  })
})

function ToastHarness() {
  const { toast } = useToast()
  return (
    <>
      <Button
        onClick={() =>
          toast({ message: 'Stopped Niah at 23:41', actionLabel: 'Undo', onAction: undoSpy })
        }
      >
        Stop
      </Button>
      <Button onClick={() => toast({ message: 'Saved' })}>Save</Button>
    </>
  )
}
const undoSpy = vi.fn()

function Follow() {
  const { toast } = useToast()
  return (
    <Button
      onClick={() =>
        toast({
          message: 'Stopped',
          actionLabel: 'Undo',
          onAction: () => toast({ message: 'Restored' }),
        })
      }
    >
      Go
    </Button>
  )
}

describe('Toast', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    undoSpy.mockClear()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('announces a message politely without stealing focus', () => {
    mountInRoot(
      <ToastProvider>
        <ToastHarness />
      </ToastProvider>,
    )
    const stop = screen.getByRole('button', { name: 'Stop' })
    stop.focus()
    act(() => {
      fireEvent.click(stop)
    })
    expect(screen.getByRole('status').textContent).toContain('Stopped Niah at 23:41')
    expect(document.activeElement).toBe(stop)
  })

  it('runs the action and dismisses', () => {
    mountInRoot(
      <ToastProvider>
        <ToastHarness />
      </ToastProvider>,
    )
    act(() => {
      fireEvent.click(screen.getByRole('button', { name: 'Stop' }))
    })
    act(() => {
      fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    })
    expect(undoSpy).toHaveBeenCalledTimes(1)
    expect(screen.queryByText('Stopped Niah at 23:41')).toBeNull()
  })

  it('lets an action show a follow-up toast that stays', () => {
    mountInRoot(
      <ToastProvider>
        <Follow />
      </ToastProvider>,
    )
    act(() => {
      fireEvent.click(screen.getByRole('button', { name: 'Go' }))
    })
    act(() => {
      fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    })
    expect(screen.getByText('Restored')).toBeTruthy()
    expect(screen.queryByText('Stopped')).toBeNull()
  })

  it('disappears on its own after the duration, and sooner for a plain message', () => {
    mountInRoot(
      <ToastProvider>
        <ToastHarness />
      </ToastProvider>,
    )
    act(() => {
      fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    })
    expect(screen.getByText('Saved')).toBeTruthy()
    act(() => {
      vi.advanceTimersByTime(3999)
    })
    expect(screen.getByText('Saved')).toBeTruthy()
    act(() => {
      vi.advanceTimersByTime(2)
    })
    expect(screen.queryByText('Saved')).toBeNull()

    act(() => {
      fireEvent.click(screen.getByRole('button', { name: 'Stop' }))
    })
    act(() => {
      vi.advanceTimersByTime(4999)
    })
    expect(screen.getByText('Stopped Niah at 23:41')).toBeTruthy()
    act(() => {
      vi.advanceTimersByTime(2)
    })
    expect(screen.queryByText('Stopped Niah at 23:41')).toBeNull()
  })

  it('replaces the current toast with the newest one', () => {
    mountInRoot(
      <ToastProvider>
        <ToastHarness />
      </ToastProvider>,
    )
    act(() => {
      fireEvent.click(screen.getByRole('button', { name: 'Stop' }))
    })
    act(() => {
      fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    })
    expect(screen.queryByText('Stopped Niah at 23:41')).toBeNull()
    expect(screen.getByText('Saved')).toBeTruthy()
  })
})
