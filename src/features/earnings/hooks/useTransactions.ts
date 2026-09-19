import { keepPreviousData, useQuery, type UseQueryResult } from '@tanstack/react-query'
import { useAuth } from '../../../hooks/useAuth'
import { queryKeys } from '../../../lib/queryClient'
import { fetchCreatorTransactions } from '../../../lib/api'
import type { Paged, TransactionRow } from '../../../lib/types'

export function useTransactions(page: number): UseQueryResult<Paged<TransactionRow>, Error> {
  const { user } = useAuth()
  const userId = user?.id ?? null
  return useQuery({
    queryKey: [...queryKeys.transactions(userId), page],
    queryFn: () => fetchCreatorTransactions(userId as string, page),
    enabled: Boolean(userId),
    placeholderData: keepPreviousData,
  })
}
