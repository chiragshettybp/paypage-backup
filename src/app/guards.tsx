import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { FullPageLoader } from '../components/ui/LoadingState'
import { useAuth } from '../hooks/useAuth'

export function GuestOnly() {
  const { session, loading, profileLoading, isProfileComplete } = useAuth()

  if (loading || (session && profileLoading)) return <FullPageLoader />

  if (session) {
    return <Navigate to={isProfileComplete ? '/dashboard' : '/onboarding'} replace />
  }

  return <Outlet />
}

export function RequireAuth() {
  const { session, loading } = useAuth()
  const location = useLocation()

  if (loading) return <FullPageLoader />
  if (!session) return <Navigate to="/login" replace state={{ from: location }} />

  return <Outlet />
}

export function RequireCreator() {
  const { session, loading, profileLoading, role } = useAuth()
  const location = useLocation()

  if (loading || (session && profileLoading)) return <FullPageLoader />
  if (!session) return <Navigate to="/login" replace state={{ from: location }} />
  if (role === 'admin') return <Navigate to="/403" replace />

  return <Outlet />
}

export function RequireCompleteProfile() {
  const { session, loading, profileLoading, isProfileComplete } = useAuth()

  if (loading || (session && profileLoading)) return <FullPageLoader />
  if (!isProfileComplete) return <Navigate to="/onboarding" replace />

  return <Outlet />
}

export function RequireAdmin() {
  const { session, loading, profileLoading, role } = useAuth()
  const location = useLocation()

  if (loading || (session && profileLoading)) return <FullPageLoader />
  if (!session) return <Navigate to="/login" replace state={{ from: location }} />
  if (role !== 'admin') return <Navigate to="/403" replace />

  return <Outlet />
}
