// @vitest-environment happy-dom
import { cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useWakeLock } from './useWakeLock'

function Probe({ active }: { active: boolean }) {
  useWakeLock(active)
  return null
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

let sentinels: Array<{ released: boolean; release: ReturnType<typeof vi.fn> }>
let request: ReturnType<typeof vi.fn>
beforeEach(() => {
  sentinels = []
  request = vi.fn(async () => {
    const s = {
      released: false,
      release: vi.fn(async function (this: { released: boolean }) {
        s.released = true
      }),
    }
    sentinels.push(s)
    return s
  })
  Object.defineProperty(navigator, 'wakeLock', { value: { request }, configurable: true })
})
afterEach(() => {
  cleanup()
  Reflect.deleteProperty(navigator, 'wakeLock')
})

describe('useWakeLock', () => {
  it('asks to keep the screen on while active, and lets go when it stops', async () => {
    const { rerender } = render(<Probe active />)
    await settle()
    expect(request).toHaveBeenCalledWith('screen')
    rerender(<Probe active={false} />)
    await settle()
    expect(sentinels[0]?.release).toHaveBeenCalled()
  })
  it('does nothing while not active', async () => {
    render(<Probe active={false} />)
    await settle()
    expect(request).not.toHaveBeenCalled()
  })
  it('lets go when the screen is left', async () => {
    const { unmount } = render(<Probe active />)
    await settle()
    unmount()
    expect(sentinels[0]?.release).toHaveBeenCalled()
  })
  it('takes it again when the app is seen again after the browser dropped it', async () => {
    render(<Probe active />)
    await settle()
    const first = sentinels[0]
    if (first) first.released = true
    document.dispatchEvent(new Event('visibilitychange'))
    await settle()
    expect(request).toHaveBeenCalledTimes(2)
  })
  it('carries on quietly when the browser says no', async () => {
    request.mockRejectedValueOnce(new Error('denied'))
    render(<Probe active />)
    await settle()
    expect(request).toHaveBeenCalledTimes(1)
  })
  it('does nothing where wake lock does not exist', async () => {
    Reflect.deleteProperty(navigator, 'wakeLock')
    expect(() => render(<Probe active />)).not.toThrow()
  })
})
