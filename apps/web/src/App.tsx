import { useEffect } from 'react'
import { useSignOut } from './auth/AuthGate'
import { BatchesScreen } from './batches/BatchesScreen'
import { StyleGuide } from './design/StyleGuide'
import { NotesScreen } from './notes/NotesScreen'
import { ScheduleScreen } from './schedule/ScheduleScreen'
import { AppShell } from './shell/AppShell'
import { normalizePath, tabFor, useRouter } from './shell/router'
import { NotFoundScreen } from './shell/screens'
import { useSync } from './sync/runtime'
import { TeamScreen } from './team/TeamScreen'

const screens: Record<string, () => React.ReactElement> = {
  '/schedule': ScheduleScreen,
  '/batches': BatchesScreen,
  '/notes': NotesScreen,
  '/team': TeamScreen,
}

export function App() {
  const { path, navigate } = useRouter()
  const { state, pending } = useSync()
  const signOut = useSignOut()

  // The bare address opens the first screen.
  useEffect(() => {
    if (normalizePath(path) === '/') navigate('/schedule', { replace: true })
  }, [path, navigate])

  if (path === '/system') return <StyleGuide />

  const tab = tabFor(path)
  const Screen = tab ? screens[tab.path] : undefined

  return (
    <AppShell status={state} pending={pending} onSignOut={signOut}>
      {Screen ? <Screen /> : path === '/' ? null : <NotFoundScreen />}
    </AppShell>
  )
}
