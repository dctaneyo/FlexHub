import type { ToastOptions } from './design/Toast'

interface RegisterOptions {
  onNeedRefresh: () => void
  onOfflineReady: () => void
  onRegisteredSW?: (url: string, registration: ServiceWorkerRegistration | undefined) => void
}
export interface PwaDeps {
  /** vite-plugin-pwa's registerSW. Returns a function that applies a waiting update. */
  register: (options: RegisterOptions) => (reload?: boolean) => Promise<void>
  toast: (options: ToastOptions) => void
  /** Clears the cached copies of the app and reloads. The last resort when an update will not arrive. */
  hardRefresh?: () => Promise<void>
  wait?: (ms: number) => Promise<void>
  now?: () => number
}

/** How long to give the service worker to fetch a new version before offering a clean reload. */
const GRACE_MS = 6000
/** The reminder is not repeated more often than this. */
const REMIND_MS = 5 * 60_000

async function clearAndReload(): Promise<void> {
  const registrations = (await navigator.serviceWorker?.getRegistrations?.()) ?? []
  await Promise.all(registrations.map((r) => r.unregister()))
  const names = (await globalThis.caches?.keys?.()) ?? []
  await Promise.all(names.map((n) => globalThis.caches.delete(n)))
  location.reload()
}

/**
 * Registers the service worker and keeps the app from going stale. A phone app that stays in
 * memory never reloads, so the browser's own check at page load never runs. This checks when the
 * app comes back into view, when the connection returns, and when the server says it has a
 * newer build. Saved work lives in the device database, so reloading into a new version loses nothing.
 */
export function setupPwa({
  register,
  toast,
  hardRefresh = clearAndReload,
  wait,
  now = Date.now,
}: PwaDeps) {
  const pause = wait ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)))
  let registration: ServiceWorkerRegistration | undefined
  let ready = false
  let shownAt = Number.NEGATIVE_INFINITY

  const update = register({
    onNeedRefresh() {
      ready = true
      announce(true)
    },
    onOfflineReady() {
      toast({ message: 'FlexHub now works without a connection' })
    },
    onRegisteredSW(_url, r) {
      registration = r
    },
  })

  function announce(force: boolean) {
    if (!force && now() - shownAt < REMIND_MS) return
    shownAt = now()
    toast({
      message: 'A new version of FlexHub is ready',
      actionLabel: 'Reload',
      persistent: true,
      onAction: () => void (ready ? update(true) : hardRefresh()),
    })
  }

  async function checkForUpdate(): Promise<void> {
    try {
      await registration?.update()
    } catch {
      // Offline or the server is restarting. The next check will try again.
    }
  }

  return {
    checkForUpdate,
    /** The server has a newer build than this page. Get it, or offer a clean reload if it will not come. */
    async newerOnServer(): Promise<void> {
      if (ready) return announce(false)
      await checkForUpdate()
      await pause(GRACE_MS)
      if (ready) return
      announce(false)
    },
  }
}
