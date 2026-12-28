import { lazy, Suspense, useEffect, useState } from 'react'
import { useSignOut } from './auth/AuthGate'
import { FloorScreen } from './batches/FloorScreen'
import { ConfirmDialog } from './design/ConfirmDialog'
import { StyleGuide } from './design/StyleGuide'
import { NotesScreen } from './notes/NotesScreen'
import { PersonScreen } from './person/PersonScreen'
import { ScheduleScreen } from './schedule/ScheduleScreen'
import { SettingsScreen } from './settings/SettingsScreen'
import { AppShell } from './shell/AppShell'
import { useAutoMissed } from './shell/autoMissed'
import { normalizePath, tabFor, useRouter } from './shell/router'
import { NotFoundScreen } from './shell/screens'
import { useSync, wipeLocalData } from './sync/runtime'
import { useDayRollover } from './team/selectedDay'
import { TeamScreen } from './team/TeamScreen'

// The liquid glass test bench and its library load only when the bench is opened.
const GlassLab = lazy(() =>
  import('./design/glass/GlassLab').then((m) => ({ default: m.GlassLab })),
)
const screens: Record<string, () => React.ReactElement> = {
  '/schedule': ScheduleScreen,
  '/floor': FloorScreen,
  '/notes': NotesScreen,
  '/team': TeamScreen,
}

export function App() {
  const { path, navigate } = useRouter()
  const { state, pending } = useSync()
  useDayRollover()
  useAutoMissed()
  const signOut = useSignOut()
  const [asking, setAsking] = useState(false)
  const leave = async () => {
    await wipeLocalData()
    signOut()
  }
  // Signing out clears the device, so anything not yet sent would be lost: say so first.
  const requestSignOut = () => (pending > 0 ? setAsking(true) : void leave())

  // The bare address opens the first screen. Batches is now Floor, so an old link still lands.
  useEffect(() => {
    const here = normalizePath(path)
    if (here === '/') navigate('/floor', { replace: true })
    else if (here === '/batches') navigate('/floor', { replace: true })
  }, [path, navigate])

  if (path === '/system') return <StyleGuide />
  if (path === '/glass')
    return (
      <Suspense fallback={null}>
        <GlassLab />
      </Suspense>
    )

  const tab = tabFor(path)
  const settingsPage = normalizePath(path) === '/settings'
  const personId = /^\/team\/([0-9a-f-]{36})$/.exec(normalizePath(path))?.[1] ?? null
  const Screen = tab ? screens[tab.path] : undefined

  return (
    <>
      <AppShell status={state} pending={pending} onSignOut={requestSignOut}>
        {settingsPage ? (
          <SettingsScreen />
        ) : personId ? (
          <PersonScreen personId={personId} />
        ) : Screen ? (
          <Screen />
        ) : path === '/' ? null : (
          <NotFoundScreen />
        )}
      </AppShell>
      <ConfirmDialog
        open={asking}
        title="Sign out with unsent changes?"
        message={`${pending} ${pending === 1 ? "change hasn't" : "changes haven't"} sent. Signing out loses ${pending === 1 ? 'it' : 'them'}.`}
        confirmLabel="Sign out anyway"
        destructive
        onConfirm={() => {
          setAsking(false)
          void leave()
        }}
        onCancel={() => setAsking(false)}
      />
    </>
  )
}
