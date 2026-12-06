import { describe, expect, it, vi } from 'vitest'
import { setupPwa } from './pwa'

function setup() {
  const update = vi.fn(async () => {})
  let handlers: { onNeedRefresh: () => void; onOfflineReady: () => void } | undefined
  const register = vi.fn((options: { onNeedRefresh: () => void; onOfflineReady: () => void }) => {
    handlers = options
    return update
  })
  const toast = vi.fn()
  setupPwa({ register, toast })
  return { register, toast, update, handlers: () => handlers as NonNullable<typeof handlers> }
}

describe('setupPwa', () => {
  it('registers the service worker once', () => {
    const { register } = setup()
    expect(register).toHaveBeenCalledTimes(1)
  })

  it('tells you when the app is ready to work without a connection', () => {
    const { toast, handlers } = setup()
    handlers().onOfflineReady()
    expect(toast).toHaveBeenCalledWith({ message: 'FlexHub now works without a connection' })
  })

  it('offers a reload when a new version is waiting, and keeps asking until answered', () => {
    const { toast, handlers } = setup()
    handlers().onNeedRefresh()
    expect(toast).toHaveBeenCalledTimes(1)
    const options = toast.mock.calls[0]?.[0]
    expect(options).toMatchObject({
      message: 'A new version of FlexHub is ready',
      actionLabel: 'Reload',
      persistent: true,
    })
  })

  it('reloads into the new version when you accept', () => {
    const { toast, update, handlers } = setup()
    handlers().onNeedRefresh()
    toast.mock.calls[0]?.[0].onAction()
    expect(update).toHaveBeenCalledWith(true)
  })
})
