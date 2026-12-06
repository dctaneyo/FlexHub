import { useEffect } from 'react'
import { useSignOut } from './auth/AuthGate'
import { StyleGuide } from './design/StyleGuide'
import { AppShell } from './shell/AppShell'
import { normalizePath, tabFor, useRouter } from './shell/router'
import {
  BatchesScreen,
  NotesScreen,
  NotFoundScreen,
  ScheduleScreen,
  TeamScreen,
} from './shell/screens'
import { useConnection } from './useConnection'

const screens: Record<string, () => React.ReactElement> = {
  '/schedule': ScheduleScreen,
  '/batches': BatchesScreen,
  '/notes': NotesScreen,
  '/team': TeamScreen,
}

export function App() {
  const { path, navigate } = useRouter()
  const status = useConnection()
  const signOut = useSignOut()

  // The bare address opens the first screen.
  useEffect(() => {
    if (normalizePath(path) === '/') navigate('/schedule', { replace: true })
  }, [path, navigate])

  if (path === '/system') return <StyleGuide />

  const tab = tabFor(path)
  const Screen = tab ? screens[tab.path] : undefined

  return (
    <AppShell status={status} onSignOut={signOut}>
      {Screen ? <Screen /> : path === '/' ? null : <NotFoundScreen />}
    </AppShell>
  )
}
