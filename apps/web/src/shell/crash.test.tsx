// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Crash } from './Crash'

const wipe = vi.hoisted(() => vi.fn(async () => {}))
vi.mock('../sync/runtime', () => ({ wipeLocalData: wipe }))

/** Throws the first time it is drawn, then behaves. */
function Fussy({ throws }: { throws: boolean }) {
  if (throws) throw new Error('boom')
  return <p>the screen</p>
}

describe('Crash', () => {
  afterEach(cleanup)

  beforeEach(() => {
    wipe.mockClear()
    // React writes the caught error to the console; the test does not need to see it.
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  it('shows a way out instead of a blank page, and says the work is safe', () => {
    render(
      <Crash what="this screen">
        <Fussy throws />
      </Crash>,
    )
    expect(
      screen.getByRole('heading', { name: /Something went wrong in this screen/ }),
    ).toBeTruthy()
    expect(screen.getByText(/safe on this device and on the server/)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy()
  })

  it('draws the screen again when asked to try again', async () => {
    const user = userEvent.setup()
    const { rerender } = render(
      <Crash>
        <Fussy throws />
      </Crash>,
    )
    rerender(
      <Crash>
        <Fussy throws={false} />
      </Crash>,
    )
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(screen.getByText('the screen')).toBeTruthy()
  })

  it('offers somewhere else to go when one screen is broken', async () => {
    const user = userEvent.setup()
    const go = vi.fn()
    render(
      <Crash away={{ label: 'Go to Floor', onClick: go }}>
        <Fussy throws />
      </Crash>,
    )
    await user.click(screen.getByRole('button', { name: 'Go to Floor' }))
    expect(go).toHaveBeenCalledTimes(1)
  })

  it('asks before clearing the device, and warns what is lost', async () => {
    const user = userEvent.setup()
    render(
      <Crash>
        <Fussy throws />
      </Crash>,
    )
    await user.click(screen.getByRole('button', { name: 'Reset this device…' }))
    expect(screen.getByText(/Anything not yet sent is lost/)).toBeTruthy()
    expect(wipe).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Yes, reset this device' })).toBeTruthy()
  })
})
