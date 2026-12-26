import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App.tsx'
import { prepareSound } from './sound/play.ts'
import { watchLook } from './state/theme-store.ts'
import './styles/base.css'
import './styles/kit.css'
import './styles/pieces.css'

watchLook()
prepareSound()

createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
