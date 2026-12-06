import { describe, expect, it, vi } from 'vitest'
import { setupPwa } from './pwa'

function setup(extra: { hardRefresh?: () => Promise<void>; now?: () => number } = {}) {
  const update = vi.fn(async () => {})
  const registrationUpdate = vi.fn(async () => {})
  type Options = {
    onNeedRefresh: () => void
    onOfflineReady: () => void
    onRegisteredSW?: (url: string, registration: ServiceWorkerRegistration | undefined) => void
  }
  let handlers: Options | undefined
  const register = vi.fn((options: Options) => {
    handlers = options
    return update
  })
  const toast = vi.fn()
  const pwa = setupPwa({ register, toast, wait: async () => {}, ...extra })
  handlers?.onRegisteredSW?.('/sw.js', {
    update: registrationUpdate,
  } as unknown as ServiceWorkerRegistration)
  return {
    pwa,
    register,
    toast,
    update,
    registrationUpdate,
    handlers: () => handlers as NonNullable<typeof handlers>,
  }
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

  it('checks for a new version on request', async () => {
    const { pwa, registrationUpdate } = setup()
    await pwa.checkForUpdate()
    expect(registrationUpdate).toHaveBeenCalledTimes(1)
  })

  it('does not fail when the check cannot reach the server', async () => {
    const { pwa, registrationUpdate } = setup()
    registrationUpdate.mockRejectedValueOnce(new Error('offline'))
    await expect(pwa.checkForUpdate()).resolves.toBeUndefined()
  })

  describe('when the server has a newer build', () => {
    it('fetches it and shows the usual toast once the new version is waiting', async () => {
      const { pwa, toast, handlers, registrationUpdate } = setup()
      registrationUpdate.mockImplementationOnce(async () => handlers().onNeedRefresh())
      await pwa.newerOnServer()
      expect(registrationUpdate).toHaveBeenCalled()
      expect(toast).toHaveBeenCalledTimes(1)
    })

    it('offers a clean reload when the new version never arrives, and uses it', async () => {
      const hardRefresh = vi.fn(async () => {})
      const { pwa, toast, update } = setup({ hardRefresh })
      await pwa.newerOnServer()
      expect(toast).toHaveBeenCalledTimes(1)
      toast.mock.calls[0]?.[0].onAction()
      expect(hardRefresh).toHaveBeenCalledTimes(1)
      expect(update).not.toHaveBeenCalled()
    })

    it('does not nag: the reminder waits five minutes', async () => {
      let time = 1_000_000
      const { pwa, toast } = setup({ now: () => time })
      await pwa.newerOnServer()
      await pwa.newerOnServer()
      expect(toast).toHaveBeenCalledTimes(1)
      time += 5 * 60_000
      await pwa.newerOnServer()
      expect(toast).toHaveBeenCalledTimes(2)
    })
  })
})
