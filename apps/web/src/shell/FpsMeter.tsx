import { useEffect, useRef, useState } from 'react'

const KEY = 'flexhub.fps'

/** On after the app is opened with ?fps=1, off with ?fps=0. Kept for the tab, not the device. */
function wanted(): boolean {
  try {
    const flag = new URLSearchParams(window.location.search).get('fps')
    if (flag === '1') sessionStorage.setItem(KEY, '1')
    if (flag === '0') sessionStorage.removeItem(KEY)
    return sessionStorage.getItem(KEY) === '1'
  } catch {
    return false
  }
}

/**
 * A small readout of how smooth the screen is, for checking on a real phone or laptop: frames a
 * second, how many frames in the last 10 seconds took too long (over 20 ms), and the longest one.
 */
export function FpsMeter() {
  const [on] = useState(wanted)
  const out = useRef<HTMLOutputElement | null>(null)
  useEffect(() => {
    if (!on) return
    let frame = 0
    let last = performance.now()
    const times: number[] = []
    const slow: { at: number; ms: number }[] = []
    let shown = last
    const tick = (now: number) => {
      const ms = now - last
      last = now
      times.push(now)
      while (times.length && (times[0] ?? 0) < now - 1000) times.shift()
      if (ms > 20) slow.push({ at: now, ms })
      while (slow.length && (slow[0]?.at ?? 0) < now - 10000) slow.shift()
      if (now - shown > 500 && out.current) {
        shown = now
        const worst = Math.round(Math.max(0, ...slow.map((s) => s.ms)))
        out.current.textContent = `${times.length} fps · ${slow.length} slow in 10 s · worst ${worst} ms`
      }
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [on])
  if (!on) return null
  return <output ref={out} className="fx-fps" aria-hidden="true" />
}
