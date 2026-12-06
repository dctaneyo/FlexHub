import { APP_NAME } from '@flexhub/shared'
import type { ConnectionState } from './connection'
import { Stack } from './design/Stack'
import { Text } from './design/Text'
import { useConnection } from './useConnection'
import './app.css'

const labels: Record<ConnectionState, string> = {
  connecting: 'Connecting',
  connected: 'Connected',
  offline: 'Offline, retrying',
}

// Placeholder home. Task 5 replaces this with the four-tab app shell.
export function App() {
  const state = useConnection()
  return (
    <main className="fx-home">
      <Stack gap="2" align="center">
        <Text as="h1" variant="title1">
          {APP_NAME}
        </Text>
        <Text tone="graphite" role="status" aria-live="polite">
          {labels[state]}
        </Text>
      </Stack>
      <a href="/system">
        <Text as="span" variant="label" tone="accent">
          Design system
        </Text>
      </a>
    </main>
  )
}
