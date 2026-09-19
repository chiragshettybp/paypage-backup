import { ErrorBoundary } from '../components/ui/ErrorBoundary'
import { AppRoutes } from './AppRoutes'

export function App() {
  return (
    <ErrorBoundary>
      <AppRoutes />
    </ErrorBoundary>
  )
}
