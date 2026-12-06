import type { ToastOptions } from './design/Toast'

interface RegisterOptions {
  onNeedRefresh: () => void
  onOfflineReady: () => void
}

export interface PwaDeps {
  /** vite-plugin-pwa's registerSW. Returns a function that applies a waiting update. */
  register: (options: RegisterOptions) => (reload?: boolean) => Promise<void>
  toast: (options: ToastOptions) => void
}

/**
 * Registers the service worker and turns its two events into plain messages.
 * Saved work lives in the device database, so reloading into a new version loses nothing.
 */
export function setupPwa({ register, toast }: PwaDeps) {
  const update = register({
    onNeedRefresh() {
      toast({
        message: 'A new version of FlexHub is ready',
        actionLabel: 'Reload',
        persistent: true,
        onAction: () => void update(true),
      })
    },
    onOfflineReady() {
      toast({ message: 'FlexHub now works without a connection' })
    },
  })
}
