import type { ConnectionState } from '@flexhub/shared'
import { type ReactNode, useState } from 'react'
import { Button } from '../design/Button'
import { Icon } from '../design/Icon'
import { IconButton } from '../design/IconButton'
import { Sheet } from '../design/Sheet'
import { Stack } from '../design/Stack'
import { Text } from '../design/Text'
import { ThemeSwitch } from '../design/ThemeSwitch'
import { useTheme } from '../design/useTheme'
import { Link, normalizePath, TABS, tabFor, useRouter } from './router'
import { SyncStatus } from './SyncStatus'
import './shell.css'

export interface AppShellProps {
  status: ConnectionState
  /** Changes waiting to be sent to the server. */
  pending?: number
  /** When given, Settings offers to sign this device out. */
  onSignOut?: () => void
  children: ReactNode
}

/**
 * The frame around every screen: a header with sync status and settings, and the four-tab
 * navigation. It is a bar at the bottom of a phone, within thumb reach, and a rail on the left
 * of a tablet or desktop.
 */
export function AppShell({ status, pending = 0, onSignOut, children }: AppShellProps) {
  const { path, navigate } = useRouter()
  const tab = tabFor(path)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const { preference, setPreference } = useTheme()

  return (
    <div className="fx-shell">
      <a className="fx-skip" href="#main">
        Skip to content
      </a>

      <header className="fx-shell__header">
        <Text as="h1" variant="title3">
          {normalizePath(path) === '/settings' ? 'Settings' : (tab?.label ?? 'FlexHub')}
        </Text>
        <div className="fx-shell__tools">
          <SyncStatus state={status} pending={pending} />
          <IconButton icon="settings" label="Settings" onClick={() => setSettingsOpen(true)} />
        </div>
      </header>

      <nav className="fx-tabs" aria-label="Main">
        {TABS.map((item) => (
          <Link key={item.path} href={item.path} match="prefix" className="fx-tab">
            <Icon name={item.icon} />
            <span className="fx-tab__label">{item.label}</span>
          </Link>
        ))}
      </nav>

      <main id="main" tabIndex={-1} className="fx-shell__main">
        <div className="fx-shell__content">{children}</div>
      </main>

      <Sheet open={settingsOpen} title="Settings" onClose={() => setSettingsOpen(false)}>
        <Stack gap="6">
          <Button
            onClick={() => {
              setSettingsOpen(false)
              navigate('/settings')
            }}
          >
            Rules and timers
          </Button>
          <Stack gap="2">
            <Text as="h3" variant="label">
              Appearance
            </Text>
            <ThemeSwitch value={preference} onChange={setPreference} fullWidth />
            <Text variant="caption" tone="graphite">
              Auto follows your device. This choice is saved on this device only.
            </Text>
          </Stack>
          {onSignOut ? (
            <Stack gap="2">
              <Text as="h3" variant="label">
                This device
              </Text>
              <Button
                icon="close"
                onClick={() => {
                  setSettingsOpen(false)
                  onSignOut()
                }}
              >
                Sign out
              </Button>
            </Stack>
          ) : null}
        </Stack>
      </Sheet>
    </div>
  )
}
