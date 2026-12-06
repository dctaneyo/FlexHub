import { useState } from 'react'

export type BatchView = 'list' | 'grid'
const KEY = 'flexhub.batchView'

function read(): BatchView {
  try {
    return localStorage.getItem(KEY) === 'grid' ? 'grid' : 'list'
  } catch {
    return 'list'
  }
}

/** Which way the batches are laid out. The choice is remembered on this device. */
export function useBatchView(): [BatchView, (view: BatchView) => void] {
  const [view, setView] = useState<BatchView>(read)
  return [
    view,
    (next) => {
      setView(next)
      try {
        localStorage.setItem(KEY, next)
      } catch {
        // Private mode can block storage. The choice then lasts until the app closes.
      }
    },
  ]
}
