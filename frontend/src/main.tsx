import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

// Placeholder shell only. T-P1-07 builds the real page shell and tokens.css.
const root = document.getElementById('root')
if (!root) throw new Error('Missing #root element')

createRoot(root).render(
  <StrictMode>
    <main>
      <h1>The Nations</h1>
      <p>Placeholder page. The shell arrives in T-P1-07.</p>
    </main>
  </StrictMode>,
)
