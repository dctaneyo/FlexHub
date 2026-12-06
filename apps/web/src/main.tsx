import '@fontsource-variable/atkinson-hyperlegible-next/wght.css'
import '@fontsource-variable/atkinson-hyperlegible-mono/wght.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import './design/index.css'
import { StyleGuide } from './design/StyleGuide'
import { initTheme } from './design/useTheme'

initTheme()

const root = document.getElementById('root')
if (!root) throw new Error('Missing #root element')

// Temporary routing until the app shell arrives in Task 5.
const Page = window.location.pathname.replace(/\/$/, '') === '/system' ? StyleGuide : App

createRoot(root).render(
  <StrictMode>
    <Page />
  </StrictMode>,
)
