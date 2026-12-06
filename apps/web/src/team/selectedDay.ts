import { useSyncExternalStore } from 'react'
import { todayIso } from '../design/date'

let selected = todayIso()
const listeners = new Set<() => void>()

/** The day every screen shows. Starts as today and stays until changed. */
export function useSelectedDay(): [string, (date: string) => void] {
  const date = useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => selected,
  )
  return [
    date,
    (next) => {
      selected = next
      for (const listener of listeners) listener()
    },
  ]
}
