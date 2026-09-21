import { keepPreviousData, useQuery, type UseQueryResult } from '@tanstack/react-query'
import { fetchAdminPlatformStats } from '../lib/api'
import { adminQueryKeys } from '../lib/invalidation'
import type { AdminPlatformStats } from '../lib/types'

export type AdminOverviewPreset = '7d' | '30d' | '90d' | '365d'

export const ADMIN_OVERVIEW_PRESET_DAYS: Record<AdminOverviewPreset, number> = {
  '7d': 7,
  '30d': 30,
  '90d': 90,
  '365d': 365,
}

export function adminOverviewPresetRange(preset: AdminOverviewPreset, now = new Date()): { from: string; to: string } {
  const to = now.toISOString()
  const days = ADMIN_OVERVIEW_PRESET_DAYS[preset]
  const from = new Date(now.getTime() - days * 86_400_000).toISOString()
  return { from, to }
}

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