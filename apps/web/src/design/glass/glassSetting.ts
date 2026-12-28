import { useSyncExternalStore } from 'react'

/**
 * Whether this device draws liquid glass with the library's lenses. It is kept on the device, not
 * synced: a slow phone can turn it off while a tablet keeps it on. Until it is set, it follows the
 * device: off when the device asks for less motion or less see-through, on otherwise. Off, every
 * control keeps its plain frosted look.
 */
const KEY = 'flexhub.liquidGlass'
const listeners = new Set<() => void>()

function deviceDefault(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return true
  return !(
    window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
    window.matchMedia('(prefers-reduced-transparency: reduce)').matches
  )
}

function read(): boolean {
  try {
    const saved = window.localStorage.getItem(KEY)
    if (saved === 'on') return true
    if (saved === 'off') return false
  } catch {
    // Storage can be blocked; fall back to the device's own preference.
  }
  return deviceDefault()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  const onStorage = (event: StorageEvent) => {
    if (event.key === KEY) listener()
  }
  window.addEventListener('storage', onStorage)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('storage', onStorage)
  }
}

export function setLiquidGlass(on: boolean) {
  try {
    window.localStorage.setItem(KEY, on ? 'on' : 'off')
  } catch {
    // Not saved, but still changed for now.
  }
  for (const listener of listeners) listener()
}

export function useLiquidGlass(): boolean {
  return useSyncExternalStore(subscribe, read, () => true)
}
