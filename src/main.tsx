import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClientProvider } from '@tanstack/react-query'
import { BrowserRouter } from 'react-router-dom'
import { Toast } from '@heroui/react'
import { queryClient } from './lib/queryClient'
import { installGlobalHandlers } from './lib/observability'
import { AuthProvider } from './hooks/useAuth'
import { SupportProvider } from './hooks/useSupport'
import { SupportPanel } from './components/support/SupportPanel'
import { App } from './app/App'
import { OfflineBanner } from './components/ui/OfflineBanner'
import './index.css'

const container = document.getElementById('root')
if (!container) throw new Error('Root container #root was not found')

// Handle hydration mismatches gracefully
const renderApp = () => {
  createRoot(container).render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <BrowserRouter>
          <AuthProvider>
            <SupportProvider>
              <OfflineBanner />
              <App />
              <SupportPanel />
              <Toast.Provider />
            </SupportProvider>
          </AuthProvider>
        </BrowserRouter>
      </QueryClientProvider>
    </StrictMode>,
  )
}

// Handle case where root is not ready (e.g., script loaded before DOM)
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', renderApp)
} else {
  renderApp()
}

// Observability (Workstream A): one place that swallows React Router's benign
// cancellation noise and captures every other unhandled error / rejection as a
// redacted, correlated event. Buffered events flush to VITE_TELEMETRY_ENDPOINT
// when the operator configures one, and are discarded silently when they don't.
installGlobalHandlers()

