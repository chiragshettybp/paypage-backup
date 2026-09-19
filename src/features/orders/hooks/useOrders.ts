import { keepPreviousData, useMutation, useQuery, type UseQueryResult } from '@tanstack/react-query'
import { useAuth } from '../../../hooks/useAuth'
import { queryKeys } from '../../../lib/queryClient'
import { fetchCreatorOrders, fetchOrderDelivery, type OrderRole } from '../../../lib/api'
import type { DeliveryInfo, EnrichedOrder, Paged } from '../../../lib/types'

interface UseOrdersArgs {
  role: OrderRole
  status: string | null
  page: number
}

export function useOrders({ role, status, page }: UseOrdersArgs): UseQueryResult<Paged<EnrichedOrder>, Error> {
  const { user } = useAuth()
  const userId = user?.id ?? null
  return useQuery({
    queryKey: queryKeys.orders(userId, role, status ?? 'all', page),
    queryFn: () => fetchCreatorOrders(userId as string, { role, status, page }),
    enabled: Boolean(userId),
    placeholderData: keepPreviousData,
  })
}

/**
 * Issues a fresh signed URL through the authenticated Edge Function, then hands
 * it to the browser. A stale link can never be reused — a new one is minted on
 * every click and expires after five minutes.
 */
export function useDownloadOrder() {
  return useMutation({
    mutationFn: async (order: EnrichedOrder): Promise<DeliveryInfo> => {
      const info = await fetchOrderDelivery(order.id)
      if (!info.download_url) {
        throw new Error(
          info.file_unavailable
            ? 'The file for this order isn’t available right now. Please contact the creator.'
            : 'No download link is available for this order.',
        )
      }
      return info
    },
    onSuccess: (info: DeliveryInfo) => {
      const url = info.download_url
      if (!url) return
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.rel = 'noopener'
      anchor.target = '_blank'
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
    },
  })
}
