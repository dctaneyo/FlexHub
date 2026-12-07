import { useEffect } from 'react'

/**
 * Keeps the screen from turning off while `active`. A phone that locks stops showing timers and
 * can pause the page. The lock is dropped by the browser when the app is hidden, so it is taken
 * again when the app is seen again. Where the browser cannot do this, nothing happens.
 */
export function useWakeLock(active: boolean): void {
  useEffect(() => {
    if (!active || typeof navigator === 'undefined' || !('wakeLock' in navigator)) return
    let lock: WakeLockSentinel | null = null
    let stopped = false
    const acquire = async () => {
      try {
        const next = await navigator.wakeLock.request('screen')
        if (stopped) void next.release()
        else lock = next
      } catch {
        // Refused, for example on low battery. The screen simply behaves as it normally does.
      }
    }
    const again = () => {
      if (document.visibilityState === 'visible' && (!lock || lock.released)) void acquire()
    }
    void acquire()
    document.addEventListener('visibilitychange', again)
    return () => {
      stopped = true
      document.removeEventListener('visibilitychange', again)
      void lock?.release()
    }
  }, [active])
}
