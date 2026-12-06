import { useSyncExternalStore } from 'react'
import { parseIso, todayIso } from '../design/date'

/** Opens on today, or on the day in the address (?day=2026-12-01), so a day can be linked to. */
function startingDay(): string {
  const asked = new URLSearchParams(globalThis.location?.search ?? '').get('day')
  return asked && parseIso(asked) ? asked : todayIso()
}

let selected = startingDay()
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
