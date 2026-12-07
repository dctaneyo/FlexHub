import { useEffect, useSyncExternalStore } from 'react'
import { parseIso, todayIso } from '../design/date'

export interface DayState {
  selected: string
  /** True when someone picked a day other than today on purpose. */
  chosen: boolean
}

/** How long the app can be out of sight before a day picked on purpose is dropped for today. */
export const STALE_AFTER_MS = 2 * 60 * 60_000

/**
 * What day to show. Following today means it moves on by itself at midnight. A day picked on
 * purpose (to look ahead or back) is kept, unless the app has been away so long that it is
 * more likely forgotten than wanted. Either way, the screen says when it is not showing today.
 */
export function rollover(state: DayState, today: string, hiddenForMs = 0): DayState {
  if (!state.chosen || state.selected === today) return { selected: today, chosen: false }
  if (hiddenForMs >= STALE_AFTER_MS) return { selected: today, chosen: false }
  return state
}

/** Opens on today, or on the day in the address (?day=2026-12-01), so a day can be linked to. */
function startingDay(): DayState {
  const asked = new URLSearchParams(globalThis.location?.search ?? '').get('day')
  const today = todayIso()
  if (asked && parseIso(asked) && asked !== today) return { selected: asked, chosen: true }
  return { selected: today, chosen: false }
}

let state = startingDay()
const listeners = new Set<() => void>()
const set = (next: DayState) => {
  if (next.selected === state.selected && next.chosen === state.chosen) return
  state = next
  for (const listener of listeners) listener()
}

/** The day every screen shows. */
export function useSelectedDay(): [string, (date: string) => void] {
  const date = useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => state.selected,
  )
  return [date, (next) => set({ selected: next, chosen: next !== todayIso() })]
}

/** Moves the day on when the date changes or the app returns after a long time. Use once, high up. */
export function useDayRollover(): void {
  useEffect(() => {
    let hiddenAt: number | null = null
    const check = (hiddenFor = 0) => set(rollover(state, todayIso(), hiddenFor))
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') hiddenAt = Date.now()
      else {
        check(hiddenAt === null ? 0 : Date.now() - hiddenAt)
        hiddenAt = null
      }
    }
    check()
    document.addEventListener('visibilitychange', onVisibility)
    const id = setInterval(() => check(), 60_000)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      clearInterval(id)
    }
  }, [])
}
