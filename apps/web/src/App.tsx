import { APP_NAME } from '@flexhub/shared'
import type { ConnectionState } from './connection'
import { useConnection } from './useConnection'

const labels: Record<ConnectionState, string> = {
  connecting: 'Connecting',
  connected: 'Connected',
  offline: 'Offline, retrying',
}

// Placeholder shell. Task 2 replaces this with the Quarter design system.
export function App() {
  const state = useConnection()
  return (
    <main className="shell">
      <h1>{APP_NAME}</h1>
      <p role="status" aria-live="polite">
        {labels[state]}
      </p>
    </main>
  )
}
