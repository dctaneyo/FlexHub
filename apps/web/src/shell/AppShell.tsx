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
import { DayBanner, DayControl } from '../team/DayBar'
import { useSelectedDay } from '../team/selectedDay'
import type { TabAlerts } from './alertCount'
import { useTabAlerts } from './alerts'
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
  const alerts = useTabAlerts()
  const tab = tabFor(path)
  const [date, setDate] = useSelectedDay()
  const settingsPage = normalizePath(path) === '/settings'
  // A team member's own page is not about a day, and neither is Settings.
  const personPage = /^\/team\/[0-9a-f-]{36}$/.test(normalizePath(path))
  const showDay = tab !== null && !settingsPage && !personPage
  const [settingsOpen, setSettingsOpen] = useState(false)
  const { preference, setPreference } = useTheme()

  return (
    <div className="fx-shell">
      <a className="fx-skip" href="#main">
        Skip to content
      </a>

      <header className="fx-shell__header">
        <div className="fx-shell__bar">
          {showDay ? <DayControl date={date} onChange={setDate} /> : null}
          {/* The tab bar already says which screen this is, so on a phone the title makes way for the
              day. It stays for screen readers, and shows again on a wider screen. */}
          <Text
            as="h1"
            variant="title3"
            className={showDay ? 'fx-shell__title fx-shell__title--aside' : 'fx-shell__title'}
          >
            {settingsPage ? 'Settings' : (tab?.label ?? 'FlexHub')}
          </Text>
          <div className="fx-shell__tools">
            <SyncStatus state={status} pending={pending} />
            <IconButton icon="settings" label="Settings" onClick={() => setSettingsOpen(true)} />
          </div>
        </div>
        {showDay ? <DayBanner date={date} onChange={setDate} /> : null}
      </header>

      <nav className="fx-tabs" aria-label="Main">
        {TABS.map((item) => (
          <Link key={item.path} href={item.path} match="prefix" className="fx-tab">
            <Icon name={item.icon} />
            <span className="fx-tab__label">{item.label}</span>
            <TabBadge path={item.path} alerts={alerts} />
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

/** A small count on a tab when something there needs you. The words are there for screen readers. */
function TabBadge({ path, alerts }: { path: string; alerts: TabAlerts }) {
  // One badge, on Floor, because that is where things get done: breaks and meals due, and timers
  // that are long or over. Schedule is for the plan and shows none.
  if (path !== '/floor') return null
  const risk = alerts.compliance.length
  const count = alerts.due + alerts.watch + alerts.over + risk
  if (count === 0) return null
  // Red when a meal is about to be out of compliance or a timer is over; amber otherwise.
  const tone: 'over' | 'watch' =
    risk > 0 || alerts.over > 0 || alerts.dueLate > 0 ? 'over' : 'watch'
  const words = risk > 0 ? 'need you, including a meal at risk' : 'need you'
  return (
    <span className="fx-tab__badge" data-tone={tone}>
      {count}
      <span className="fx-visually-hidden"> {words}</span>
    </span>
  )
}
