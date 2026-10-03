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

/**
 * Keeps signed-in users out of the marketing landing page. Sends them to the
 * home their role actually uses: admins land in /admin rather than being
 * bounced through /dashboard, where RequireCreator would reject them with 403.
 * Sign-out still works because the session is already cleared by then.
 */
export function RedirectIfAuthenticated() {
  const { session, loading, profileLoading, isProfileComplete, role } = useAuth()

  if (loading || (session && profileLoading)) return <FullPageLoader />

  if (!session) return <Outlet />

  const to = role === 'admin' ? '/admin' : isProfileComplete ? '/dashboard' : '/onboarding'
  return <Navigate to={to} replace />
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
