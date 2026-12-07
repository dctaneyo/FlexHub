import type { ConnectionState } from '@flexhub/shared'
import { Icon } from '../design/Icon'
import './shell.css'

export interface SyncStatusProps {
  state: ConnectionState
  /** Changes made on this device that the server does not have yet. */
  pending?: number
}

const changes = (n: number) => `${n} ${n === 1 ? 'change' : 'changes'}`

export function syncLabel(state: ConnectionState, pending: number): string {
  if (state === 'offline') return pending > 0 ? `Offline, ${changes(pending)} waiting` : 'Offline'
  if (state === 'connecting') return 'Connecting'
  return pending > 0 ? `Sending ${changes(pending)}` : 'Synced'
}

/**
 * Whether what you see is saved. Always text, so it never relies on color, and it names how
 * many changes are waiting while the connection is down.
 */
export function SyncStatus({ state, pending = 0 }: SyncStatusProps) {
  return (
    <span
      role="status"
      aria-live="polite"
      className="fx-sync"
      data-state={state}
      // All is well: nothing to look at, but still announced to a screen reader.
      data-quiet={
        state !== 'offline' && state !== 'connecting' && pending === 0 ? 'true' : undefined
      }
    >
      {state === 'offline' ? <Icon name="offline" size="sm" /> : null}
      {syncLabel(state, pending)}
    </span>
  )
}
