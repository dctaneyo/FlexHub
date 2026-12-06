// This import must stay first: it declares the CSS layer order (tokens, base, components).
// The bundler takes layer order from whichever stylesheet names the layers first.
import './design/index.css'
import '@fontsource-variable/atkinson-hyperlegible-next/wght.css'
import '@fontsource-variable/atkinson-hyperlegible-mono/wght.css'
import { registerSW } from 'virtual:pwa-register'
import { StrictMode, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { AuthGate } from './auth/AuthGate'
import { ToastProvider, useToast } from './design/Toast'
import { initTheme } from './design/useTheme'
import { setupPwa } from './pwa'
import { RouterProvider } from './shell/router'
import { onNewerServer } from './update'

initTheme()

/** Registers the service worker in production builds, where there is one, and keeps it current. */
function Pwa() {
  const { toast } = useToast()
  useEffect(() => {
    if (!import.meta.env.PROD) return
    const pwa = setupPwa({ register: registerSW, toast })
    const check = () => {
      if (document.visibilityState === 'visible') void pwa.checkForUpdate()
    }
    window.addEventListener('online', check)
    document.addEventListener('visibilitychange', check)
    const off = onNewerServer(() => void pwa.newerOnServer())
    return () => {
      window.removeEventListener('online', check)
      document.removeEventListener('visibilitychange', check)
      off()
    }
  }, [toast])
  return null
}
const root = document.getElementById('root')
if (!root) throw new Error('Missing #root element')

createRoot(root).render(
  <StrictMode>
    <RouterProvider>
      <ToastProvider>
        <Pwa />
        <AuthGate>
          <App />
        </AuthGate>
      </ToastProvider>
    </RouterProvider>
  </StrictMode>,
)
