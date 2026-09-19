import { useQuery, type UseQueryResult } from '@tanstack/react-query'
import { useAuth } from '../../../hooks/useAuth'
import { fetchMyStorefront } from '../../../lib/api'
import { queryKeys } from '../../../lib/queryClient'
import type { CreatorStorefront } from '../../../lib/types'

export function useMyStorefront(): UseQueryResult<CreatorStorefront | null, Error> {
  const { user } = useAuth()
  const userId = user?.id ?? null

  return useQuery<CreatorStorefront | null>({
    queryKey: queryKeys.myStorefront(userId),
    queryFn: () => fetchMyStorefront(userId as string),
    enabled: Boolean(userId),
  })
}
