import { createRoot } from 'react-dom/client'
import App from './App'
import './styles.css'

if (window.api.platform === 'darwin') {
  document.body.classList.add('platform-darwin')
}

// No StrictMode: panes own real ptys, and double-mounted effects in dev would
// churn shell processes. TerminalPane still guards against double effects.
createRoot(document.getElementById('root')!).render(<App />)
