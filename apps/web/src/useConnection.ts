import { useEffect, useSyncExternalStore } from 'react'
import { ConnectionMonitor, type ConnectionState } from './connection'

const protocol = location.protocol === 'https:' ? 'wss' : 'ws'
const monitor = new ConnectionMonitor({ url: `${protocol}://${location.host}/ws` })

export function useConnection(): ConnectionState {
  useEffect(() => {
    monitor.start()
    const retry = () => monitor.retryNow()
    const retryWhenVisible = () => {
      if (document.visibilityState === 'visible') monitor.retryNow()
    }
    const drop = () => monitor.goOffline()
    window.addEventListener('online', retry)
    window.addEventListener('offline', drop)
    document.addEventListener('visibilitychange', retryWhenVisible)
    return () => {
      window.removeEventListener('online', retry)
      window.removeEventListener('offline', drop)
      document.removeEventListener('visibilitychange', retryWhenVisible)
      monitor.stop()
    }
  }, [])

  return useSyncExternalStore(monitor.subscribe, monitor.getState)
}
