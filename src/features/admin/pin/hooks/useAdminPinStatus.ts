import { useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchAdminPinStatus } from '../../lib/pin'
import { queryKeys } from '../../../../lib/queryClient'

export function useAdminPinStatus(enabled = true) {
  return useQuery({
    queryKey: queryKeys.adminPinStatus,
    queryFn: () => fetchAdminPinStatus(),
    enabled,
    staleTime: 30_000,
  })
}

export function useRefreshAdminPinStatus() {
  const client = useQueryClient()
  return async () => {
    await client.invalidateQueries({ queryKey: queryKeys.adminPinStatus })
  }
}