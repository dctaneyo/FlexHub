// This import must stay first: it declares the CSS layer order (tokens, base, components).
// The bundler takes layer order from whichever stylesheet names the layers first.
import './design/index.css'
import '@fontsource-variable/atkinson-hyperlegible-next/wght.css'
import '@fontsource-variable/atkinson-hyperlegible-mono/wght.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { StyleGuide } from './design/StyleGuide'
import { ToastProvider } from './design/Toast'
import { initTheme } from './design/useTheme'

initTheme()

const root = document.getElementById('root')
if (!root) throw new Error('Missing #root element')

// Temporary routing until the app shell arrives in Task 5.
const Page = window.location.pathname.replace(/\/$/, '') === '/system' ? StyleGuide : App

createRoot(root).render(
  <StrictMode>
    <ToastProvider>
      <Page />
    </ToastProvider>
  </StrictMode>,
)
