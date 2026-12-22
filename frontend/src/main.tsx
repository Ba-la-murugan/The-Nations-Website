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

// S22: the service worker is registered from the site's own address in
// production only. In development, unregister any leftover service worker and
// clear its cache so Vite's live reloads are never served stale files.
if ('serviceWorker' in navigator) {
  if (import.meta.env.PROD) {
    window.addEventListener('load', () => {
      void navigator.serviceWorker.register('/sw.js').catch(() => {
        // A failed registration only costs the offline page.
      })
    })
  } else {
    void navigator.serviceWorker.getRegistrations().then((regs) => {
      for (const reg of regs) void reg.unregister()
    })
    if ('caches' in window) {
      void caches.keys().then((keys) => {
        for (const key of keys) {
          if (key.startsWith('nations-')) void caches.delete(key)
        }
      })
    }
  }
}
