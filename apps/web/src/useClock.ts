import { useEffect, useState } from 'react'

/** The current time in milliseconds, refreshed on an interval and when the app comes back into view. */
export function useClock(everyMs = 30_000): number {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    const tick = () => setNow(Date.now())
    tick()
    const id = setInterval(tick, everyMs)
    // A phone that slept catches up the moment the app is seen again.
    document.addEventListener('visibilitychange', tick)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [everyMs])
  return now
}
