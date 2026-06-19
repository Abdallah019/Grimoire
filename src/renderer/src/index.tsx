import { Component } from 'react'
import type { ErrorInfo, ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import './styles.css'

if (window.api.platform === 'darwin') {
  document.body.classList.add('platform-darwin')
}

// Track OS full screen so the topbar can drop the macOS traffic-light padding
// when those buttons are hidden. Subscribed here (at script load) so the
// listener exists before main's initial did-finish-load push arrives.
window.api.window.onFullScreenChange((isFullScreen) => {
  document.body.classList.toggle('is-fullscreen', isFullScreen)
})

/** One unexpected render error must not white-screen the whole terminal. */
class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null }

  static getDerivedStateFromError(error: Error): { error: Error } {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('renderer crashed', error, info.componentStack)
  }

  render(): ReactNode {
    if (this.state.error) {
      return (
        <div className="crash-screen">
          <h2>Something broke</h2>
          <pre>{this.state.error.message}</pre>
          <button className="btn-primary" onClick={() => window.location.reload()}>
            Reload
          </button>
        </div>
      )
    }
    return this.props.children
  }
}

// No StrictMode: panes own real ptys, and double-mounted effects in dev would
// churn shell processes. TerminalPane still guards against double effects.
createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>
)
