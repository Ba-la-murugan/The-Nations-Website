import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import './styles/global.css'
import { App } from './App'
import { ThemeProvider, applyTheme, readStoredTheme } from './lib/theme'
import { SessionProvider } from './lib/session'

// The theme is set before the first paint so the page never flashes (S2).
applyTheme(readStoredTheme() ?? (window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark'))

const root = document.getElementById('root')
if (!root) throw new Error('Missing #root element')

createRoot(root).render(
  <StrictMode>
    <ThemeProvider>
      <SessionProvider>
        <BrowserRouter>
          <App />
        </BrowserRouter>
      </SessionProvider>
    </ThemeProvider>
  </StrictMode>,
)

// S22: the service worker is registered from the site's own address. It is not
// registered in development, where Vite's module reloads would fight the cache.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('/sw.js').catch(() => {
      // A failed registration only costs the offline page.
    })
  })
}
