import type { ConnectionState } from '@flexhub/shared'
import { useEffect, useState } from 'react'
import { Icon } from '../design/Icon'
import { Sheet } from '../design/Sheet'
import { Text } from '../design/Text'
import { openEngine } from '../sync/runtime'
import { waitingWords } from './waiting'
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
 * many changes are waiting while the connection is down. With anything waiting it can be tapped to
 * see what, so you know what has not reached the server yet.
 */
export function SyncStatus({ state, pending = 0 }: SyncStatusProps) {
  const [open, setOpen] = useState(false)
  const status = (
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
  if (pending === 0) return status
  return (
    <>
      <button
        type="button"
        className="fx-sync__open"
        aria-haspopup="dialog"
        // Its words are a live status, which a button does not take its name from, so it says them.
        aria-label={`${syncLabel(state, pending)}. Show what is waiting`}
        onClick={() => setOpen(true)}
      >
        {status}
      </button>
      {open ? (
        <WaitingSheet state={state} pending={pending} onClose={() => setOpen(false)} />
      ) : null}
    </>
  )
}
function WaitingSheet(props: { state: ConnectionState; pending: number; onClose: () => void }) {
  const [words, setWords] = useState<string[] | null>(null)
  // Counted again whenever the number waiting changes, so the list goes down as they send.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the count is the reason to read again
  useEffect(() => {
    let current = true
    void openEngine()
      .then((e) => e?.pendingByTable() ?? {})
      .then((counts) => current && setWords(waitingWords(counts)))
    return () => {
      current = false
    }
  }, [props.pending])
  return (
    <Sheet open title="Waiting to send" onClose={props.onClose}>
      <div className="fx-waiting">
        {words === null ? null : (
          <ul className="fx-waiting__list">
            {words.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        )}
        <Text tone="graphite">
          {props.state === 'offline'
            ? 'These are saved on this device and send by themselves once it is back online. Signing out now would lose them.'
            : 'These are saved on this device and are on their way to the server now.'}
        </Text>
      </div>
    </Sheet>
  )
}
