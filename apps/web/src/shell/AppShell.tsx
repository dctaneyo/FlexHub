import type { ConnectionState } from '@flexhub/shared'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { ChoicePill } from '../design/ChoicePill'
import { Icon } from '../design/Icon'
import { IconButton } from '../design/IconButton'
import { MenuPopover } from '../design/Menu'
import { Text } from '../design/Text'
import { askForNoteLine } from '../notes/wanted'
import { DayControl } from '../team/DayBar'
import { useSelectedDay } from '../team/selectedDay'
import type { TabAlerts } from './alertCount'
import { useTabAlerts } from './alerts'
import { Crash } from './Crash'
import { FpsMeter } from './FpsMeter'
import { MealWatch } from './MealWatch'
import { Link, normalizePath, TABS, tabFor, useRouter } from './router'
import { SyncStatus } from './SyncStatus'
import { useLayout } from './useLayout'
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
  const settingsButton = useRef<HTMLButtonElement | null>(null)
  // On a tablet or desktop the tabs are a sidebar: slim, with icons only, until it is opened.
  // Open, it lies over the page and stays open while you move between screens. Touching the
  // page, Escape, or the sidebar button slides it shut again.
  const wide = useLayout() !== 'phone'
  const [sideOpen, setSideOpen] = useState(false)
  const side = useRef<HTMLDivElement | null>(null)
  const sideButton = useRef<HTMLButtonElement | null>(null)
  // "N" on a keyboard starts a note from any screen.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== 'n' || event.repeat || event.defaultPrevented) return
      if (event.metaKey || event.ctrlKey || event.altKey) return
      const target = event.target as HTMLElement | null
      if (target?.closest('input, textarea, [contenteditable="true"], [role="dialog"]')) return
      if (document.querySelector('.fx-scrim, .fx-popover-scrim')) return
      event.preventDefault()
      askForNoteLine()
      if (normalizePath(location.pathname) !== '/notes') navigate('/notes')
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [navigate])
  useEffect(() => {
    if (!sideOpen) return
    const outside = (event: Event) => {
      if (!side.current?.contains(event.target as Node)) setSideOpen(false)
    }
    // Focus leaving it closes it only when the Tab key moved it: a screen that focuses its own
    // first field when it opens (Notes does) is not someone touching the page.
    let tabbing = false
    const focusOutside = (event: Event) => {
      if (tabbing) outside(event)
    }
    const onKey = (event: KeyboardEvent) => {
      tabbing = event.key === 'Tab'
      if (event.key !== 'Escape') return
      setSideOpen(false)
      sideButton.current?.focus()
    }
    document.addEventListener('pointerdown', outside, true)
    document.addEventListener('focusin', focusOutside)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', outside, true)
      document.removeEventListener('focusin', focusOutside)
      document.removeEventListener('keydown', onKey)
    }
  }, [sideOpen])
  const navRef = useRef<HTMLElement | null>(null)
  const tabIndex = TABS.findIndex((t) => t.path === tab?.path)
  const tabs = (
    <nav ref={navRef} className="fx-tabs" aria-label="Main" id="fx-side-tabs">
      <ChoicePill key={wide ? 'side' : 'bar'} index={tabIndex} item=".fx-tab" vertical={wide} />
      {TABS.map((item) => (
        <Link key={item.path} href={item.path} match="prefix" className="fx-tab">
          <Icon name={item.icon} />
          <span className="fx-tab__label">{item.label}</span>
          <TabBadge path={item.path} alerts={alerts} />
        </Link>
      ))}
    </nav>
  )
  return (
    <div className="fx-shell">
      <FpsMeter />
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
            <IconButton
              ref={settingsButton}
              icon="settings"
              label="Settings"
              aria-haspopup="menu"
              aria-expanded={settingsOpen}
              onClick={() => setSettingsOpen(true)}
            />
          </div>
        </div>
      </header>

      {wide ? (
        <div ref={side} className="fx-side" data-open={sideOpen ? 'true' : undefined}>
          <div className="fx-side__glass">
            <div className="fx-side__top">
              <IconButton
                ref={sideButton}
                className="fx-side__toggle"
                icon="sidebar"
                label="Sidebar"
                aria-expanded={sideOpen}
                aria-controls="fx-side-tabs"
                onClick={() => setSideOpen((open) => !open)}
              />
              <span className="fx-side__name" aria-hidden="true">
                FlexHub
              </span>
            </div>
            {tabs}
          </div>
        </div>
      ) : (
        tabs
      )}

      <MealWatch items={alerts.compliance} />
      <main id="main" tabIndex={-1} className="fx-shell__main">
        <div className="fx-shell__content">
          {/* Keyed by screen, so moving to another one clears a crash behind you. */}
          <Crash
            key={tab?.path ?? path}
            what="this screen"
            away={
              tab?.path === '/floor'
                ? undefined
                : { label: 'Go to Floor', onClick: () => navigate('/floor') }
            }
          >
            {children}
          </Crash>
        </div>
      </main>

      {settingsOpen ? (
        <MenuPopover
          label="Settings"
          anchor={settingsButton}
          onClose={() => {
            setSettingsOpen(false)
            settingsButton.current?.focus()
          }}
          items={[
            { label: 'Settings', icon: 'settings', onSelect: () => navigate('/settings') },
            ...(onSignOut
              ? [
                  {
                    label: 'Sign out',
                    icon: 'sign-out' as const,
                    danger: true,
                    onSelect: onSignOut,
                  },
                ]
              : []),
          ]}
        />
      ) : null}
    </div>
  )
}

/** A small count on a tab when something there needs you. The words are there for screen readers. */
function TabBadge({ path, alerts }: { path: string; alerts: TabAlerts }) {
  // One badge, on Floor, because that is where things get done: meals at risk, and timers that
  // are long or over. Schedule is for the plan and shows none.
  if (path !== '/floor') return null
  const risk = alerts.compliance.length
  const count = alerts.watch + alerts.over + risk
  if (count === 0) return null
  // Red when a meal is about to be out of compliance or a timer is over; amber otherwise.
  const tone: 'over' | 'watch' = risk > 0 || alerts.over > 0 ? 'over' : 'watch'
  const words = risk > 0 ? 'need you, including a meal at risk' : 'need you'
  return (
    <span className="fx-tab__badge" data-tone={tone}>
      {count}
      <span className="fx-visually-hidden"> {words}</span>
    </span>
  )
}
