import { keepPreviousData, useQuery, type UseQueryResult } from '@tanstack/react-query'
import { fetchAdminPlatformStats } from '../lib/api'
import { adminQueryKeys } from '../lib/invalidation'
import type { AdminPlatformStats } from '../lib/types'

export type AdminOverviewRange = { from: string; to: string }

export interface AdminOverviewQueryOptions extends AdminOverviewRange {
  enabled?: boolean
}

export function useAdminOverview({
  from,
  to,
  enabled = true,
}: AdminOverviewQueryOptions): UseQueryResult<AdminPlatformStats, Error> {
  return useQuery({
    queryKey: adminQueryKeys.overview(from, to),
    queryFn: () => fetchAdminPlatformStats(from, to),
    enabled,
    placeholderData: keepPreviousData,
    staleTime: 30_000,
    refetchInterval: 60_000,
  })
}