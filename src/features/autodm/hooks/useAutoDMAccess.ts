import { useQuery, type UseQueryResult } from '@tanstack/react-query'
import { queryKeys } from '../../../lib/queryClient'
import { fetchAutoDMAccess, fetchAutoDMHistory } from '../lib/api'
import type { AutoDMAccess, AutoDMHistoryEntry } from '../lib/types'

/** Current access state. Mounted by the page; realtime keeps it fresh, so no
 *  polling is needed here. */
export function useAutoDMAccess(userId: string | null | undefined): UseQueryResult<AutoDMAccess, Error> {
  return useQuery({
    queryKey: queryKeys.autodmAccess(userId ?? null),
    queryFn: fetchAutoDMAccess,
    enabled: Boolean(userId),
  })
}

/** Full attempt history, including rejected attempts. Only fetched once the
 *  creator has actually made a request — an empty-state page never needs it. */
export function useAutoDMHistory(
  userId: string | null | undefined,
  enabled: boolean,
): UseQueryResult<AutoDMHistoryEntry[], Error> {
  return useQuery({
    queryKey: queryKeys.autodmHistory(userId ?? null),
    queryFn: fetchAutoDMHistory,
    enabled: Boolean(userId) && enabled,
  })
}