// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ToastProvider } from '../design/Toast'
import { useWrite } from './useWrite'

function Saver({ run }: { run: () => Promise<unknown> }) {
  const write = useWrite()
  return (
    <button type="button" onClick={() => write(run)}>
      Save
    </button>
  )
}

const mount = (run: () => Promise<unknown>) =>
  render(
    <ToastProvider>
      <Saver run={run} />
    </ToastProvider>,
  )

describe('useWrite', () => {
  afterEach(cleanup)
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  it('says so when a write could not be saved', async () => {
    const user = userEvent.setup()
    mount(() => Promise.reject(new Error('no room on the device')))
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByText('Not saved. Try that again.')).toBeTruthy()
  })

  it('stays quiet when the write is saved', async () => {
    const user = userEvent.setup()
    const run = vi.fn(async () => 'ok')
    mount(run)
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(run).toHaveBeenCalledTimes(1)
    expect(screen.queryByText('Not saved. Try that again.')).toBeNull()
  })
})
