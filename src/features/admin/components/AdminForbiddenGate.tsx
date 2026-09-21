import type { ReactNode } from 'react'
import { ShieldAlert } from 'lucide-react'
import { useAuth } from '../../../hooks/useAuth'
import { useIsAdmin } from '../hooks/useIsAdmin'
import { FullPageLoader } from '../../../components/ui/LoadingState'
import { EmptyState } from '../../../components/ui/EmptyState'

export function AdminForbiddenGate({ children }: { children: ReactNode }) {
  const { loading } = useAuth()
  const isAdmin = useIsAdmin()

  if (loading) return <FullPageLoader />

  if (!isAdmin) {
    return (
      <EmptyState
        icon={ShieldAlert}
        title="You don’t have access to this section"
        description="Only users with the Admin role can view this area. If you believe this is a mistake, contact the platform administrator."
      />
    )
  }

  return children
}