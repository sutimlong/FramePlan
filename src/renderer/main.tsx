import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { getAppName } from '@/lib/appInfo'
import './styles/app.css'
import './styles/print.css'

document.title = getAppName()
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
