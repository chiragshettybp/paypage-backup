import { keepPreviousData, useQuery, type UseQueryResult } from '@tanstack/react-query'
import { fetchAdminProfit, fetchAdminRevenueSummary, type AdminReportingOptions } from '../../lib/api'
import { adminQueryKeys } from '../../lib/invalidation'
import type { AdminProfitJson, AdminRevenueSummaryJson } from '../../lib/types'

export interface RevenueQueryOptions extends AdminReportingOptions {
  enabled?: boolean
}

export function useAdminRevenueSummary(
  options: RevenueQueryOptions,
): UseQueryResult<AdminRevenueSummaryJson, Error> {
  return useQuery({
    queryKey: adminQueryKeys.revenueSummary(
      options.from,
      options.to,
      options.bucket ?? 'day',
      options.creator ?? null,
      options.product ?? null,
      options.session ?? null,
    ),
    queryFn: () => fetchAdminRevenueSummary(options),
    enabled: options.enabled,
    placeholderData: keepPreviousData,
    staleTime: 30_000,
    refetchInterval: 60_000,
  })
}

export function useAdminProfit(
  options: AdminReportingOptions & { enabled?: boolean },
): UseQueryResult<AdminProfitJson, Error> {
  return useQuery({
    queryKey: adminQueryKeys.profit(options.from, options.to, options.bucket ?? 'day'),
    queryFn: () => fetchAdminProfit(options),
    enabled: options.enabled,
    placeholderData: keepPreviousData,
    staleTime: 30_000,
    refetchInterval: 60_000,
  })
}