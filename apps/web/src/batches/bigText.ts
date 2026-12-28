import { useState } from 'react'

const KEY = 'flexhub.floorBigText'
/** Bigger names and clocks on the Floor, kept on this device, for a tablet on a wall or a cart. */
export function useBigText(): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState(() => {
    try {
      return localStorage.getItem(KEY) === '1'
    } catch {
      return false
    }
  })
  const set = (next: boolean) => {
    setOn(next)
    try {
      if (next) localStorage.setItem(KEY, '1')
      else localStorage.removeItem(KEY)
    } catch {}
  }
  return [on, set]
}
