import { useQuery, type UseQueryResult } from '@tanstack/react-query'
import { useAuth } from '../../../hooks/useAuth'
import { queryKeys } from '../../../lib/queryClient'
import { fetchCreatorOverview, type CreatorOverview } from '../../../lib/api'

export function useOverview(): UseQueryResult<CreatorOverview, Error> {
  const { user } = useAuth()
  const userId = user?.id ?? null
  return useQuery({
    queryKey: queryKeys.overview(userId),
    queryFn: () => fetchCreatorOverview(userId as string),
    enabled: Boolean(userId),
  })
}
