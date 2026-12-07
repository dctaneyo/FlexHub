import { useState } from 'react'
/**
 * A hint that fades once it has done its job: shown until the thing it explains has been done
 * `times` times on this device, then gone for good.
 */
export function useFadingHint(key: string, times: number): [show: boolean, used: () => void] {
  const read = () => {
    try {
      return Number(localStorage.getItem(key)) || 0
    } catch {
      return 0
    }
  }
  const [count, setCount] = useState(read)
  const used = () => {
    if (count >= times) return
    const next = count + 1
    setCount(next)
    try {
      localStorage.setItem(key, String(next))
    } catch {
      // Private mode can block storage. The hint then lasts until the app closes.
    }
  }
  return [count < times, used]
}
