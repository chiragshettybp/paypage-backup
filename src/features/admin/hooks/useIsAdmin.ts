import { useAuth } from '../../../hooks/useAuth'

export function useIsAdmin(): boolean {
  const { isAdmin, profileLoading } = useAuth()
  return isAdmin && !profileLoading
}