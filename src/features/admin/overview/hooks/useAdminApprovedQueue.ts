import { useQuery, type UseQueryResult } from '@tanstack/react-query'
import { fetchAdminWithdrawals } from '../../lib/api'
import type { AdminWithdrawal, Paged } from '../../lib/types'

export const OVERVIEW_APPROVED_QUEUE_SIZE = 100

export const adminOverviewApprovedQueueKey = ['admin-overview', 'approved-queue'] as const

export function useAdminApprovedQueue(): UseQueryResult<Paged<AdminWithdrawal>, Error> {
  return useQuery({
    queryKey: adminOverviewApprovedQueueKey,
    queryFn: () =>
      fetchAdminWithdrawals({
        status: 'approved',
        page: 0,
        pageSize: OVERVIEW_APPROVED_QUEUE_SIZE,
      }),
    staleTime: 30_000,
    refetchInterval: 60_000,
  })
}