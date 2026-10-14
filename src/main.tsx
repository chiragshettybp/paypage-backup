import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClientProvider } from '@tanstack/react-query'
import { BrowserRouter } from 'react-router-dom'
import { Toast } from '@heroui/react'
import { queryClient } from './lib/queryClient'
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

// Graceful handling of unhandled promise rejections
window.addEventListener('unhandledrejection', (event) => {
  // Suppress unhandled rejections from React Router navigation during unmount
  // Only log non-cancellation errors in development
  if (import.meta.env.DEV) {
    const reason = event.reason
    if (reason?.message?.includes?.('Transition was cancelled') ||
        reason?.message?.includes?.('Avoided redundant navigation')) {
      event.preventDefault()
    }
  }
})

// Handle global errors for better debugging
window.addEventListener('error', (event) => {
  // Suppress React Router navigation errors
  if (event.message?.includes?.('Transition was cancelled') ||
      event.message?.includes?.('Avoided redundant navigation')) {
    event.preventDefault()
  }
})

