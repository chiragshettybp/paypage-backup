import { useQuery, type UseQueryResult } from '@tanstack/react-query'
import { useAuth } from '../../../hooks/useAuth'
import { queryKeys } from '../../../lib/queryClient'
import { fetchCreatorBalanceSummary } from '../../../lib/api'
import type { BalanceSummary } from '../../../lib/types'

export function useBalance(): UseQueryResult<BalanceSummary, Error> {
  const { user } = useAuth()
  const userId = user?.id ?? null
  return useQuery({
    queryKey: queryKeys.balance(userId),
    queryFn: () => fetchCreatorBalanceSummary(userId as string),
    enabled: Boolean(userId),
  })
}
