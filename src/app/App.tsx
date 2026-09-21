import { ErrorBoundary } from '../components/ui/ErrorBoundary'
import { ContentProtection } from '../components/ui/ContentProtection'
import { AppRoutes } from './AppRoutes'

export function App() {
  return (
    <ErrorBoundary>
      <ContentProtection />
      <AppRoutes />
    </ErrorBoundary>
  )
}
