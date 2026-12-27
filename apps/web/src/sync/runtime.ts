import { ConnectionMonitor, type ConnectionState, type TableName } from '@flexhub/shared'
import { useEffect, useSyncExternalStore } from 'react'
import { serverVersionSeen } from '../update'
import { LocalDb } from './db'
import { SyncEngine } from './engine'

const protocol = location.protocol === 'https:' ? 'wss' : 'ws'
let engine: SyncEngine | null = null
const monitor = new ConnectionMonitor({
  url: `${protocol}://${location.host}/ws`,
  onConnected: (hello) => {
    void engine?.onConnected()
    serverVersionSeen(hello.version)
  },
  onMessage: (data) => void engine?.onMessage(data),
})
let opening: Promise<SyncEngine | null> | null = null

/** The device's engine, once it is open. Null if this browser cannot store data locally. */
export function openEngine(): Promise<SyncEngine | null> {
  opening ??= SyncEngine.open({ db: new LocalDb(), send: (data) => monitor.send(data) })
    .then((opened) => {
      engine = opened
      return opened
    })
    .catch(() => null)
  return opening
}

/** Clears this device's copy of the data. For signing out. */
export async function wipeLocalData(): Promise<void> {
  await (await openEngine())?.wipe()
}

/**
 * Opens the local data, then connects. Connecting waits for the data so that nothing the server
 * sends arrives before there is somewhere to put it.
 */
export function useSync(): { state: ConnectionState; pending: number } {
  useEffect(() => {
    let active = true
    // Ask the browser not to clear this data when the device is short on space.
    void navigator.storage?.persist?.()
    void openEngine().then(() => {
      if (active) monitor.start()
    })
    // A phone that was in a pocket may hold a socket that died silently, so refresh on return.
    const refresh = () => {
      if (monitor.getState() === 'connected') monitor.reconnect()
      else monitor.retryNow()
    }
    const onVisible = () => {
      if (document.visibilityState === 'visible') refresh()
    }
    const drop = () => monitor.goOffline()
    window.addEventListener('online', refresh)
    window.addEventListener('offline', drop)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      active = false
      window.removeEventListener('online', refresh)
      window.removeEventListener('offline', drop)
      document.removeEventListener('visibilitychange', onVisible)
      monitor.stop()
    }
  }, [])
  const state = useSyncExternalStore(monitor.subscribe, monitor.getState)
  const pending = useSyncExternalStore(
    (listener) => {
      let off = () => {}
      let cancelled = false
      void openEngine().then((e) => {
        if (!cancelled && e) off = e.subscribePending(listener)
      })
      return () => {
        cancelled = true
        off()
      }
    },
    () => engine?.getPending() ?? 0,
  )
  return { state, pending }
}

export type { TableName }
/**
 * Whether this device is still getting its first copy of the data, and how many rows have come so
 * far. On a device that has synced before it is false at once: what it has is shown while the rest
 * comes. A device with no connection is not waiting for anything.
 */
export function useFirstSync(): { loading: boolean; received: number } {
  const connection = useSyncExternalStore(monitor.subscribe, monitor.getState)
  const status = useSyncExternalStore(
    (listener) => {
      let off = () => {}
      let cancelled = false
      void openEngine().then((e) => {
        if (!cancelled && e) {
          off = e.subscribeSync(listener)
          listener()
        }
      })
      return () => {
        cancelled = true
        off()
      }
    },
    () =>
      engine
        ? `${engine.hasSynced() ? 1 : 0}:${engine.isCatchingUp() ? 1 : 0}:${engine.received}`
        : 'none',
  )
  if (status === 'none') return { loading: connection !== 'offline', received: 0 }
  const [synced, , received] = status.split(':')
  return { loading: synced === '0' && connection !== 'offline', received: Number(received) }
}
