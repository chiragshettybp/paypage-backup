import { keepPreviousData, useQuery, type UseQueryResult } from '@tanstack/react-query'
import { useAuth } from '../../../hooks/useAuth'
import { queryKeys } from '../../../lib/queryClient'
import { fetchWithdrawals } from '../../../lib/api'
import type { Withdrawal } from '../../../lib/types'

export function useWithdrawals(): UseQueryResult<Withdrawal[], Error> {
  const { user } = useAuth()
  const userId = user?.id ?? null
  return useQuery({
    queryKey: queryKeys.withdrawals(userId),
    queryFn: () => fetchWithdrawals(userId as string),
    enabled: Boolean(userId),
    placeholderData: keepPreviousData,
  })
}
