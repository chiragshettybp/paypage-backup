import { useQuery, type UseQueryResult } from '@tanstack/react-query'
import { fetchAvailableSlots, fetchProductForStorefront, fetchSessionForStorefront } from '../../../lib/api'
import { queryKeys } from '../../../lib/queryClient'
import type { SessionSlot, StorefrontProduct, StorefrontSession } from '../../../lib/types'

export function usePublicProduct(
  creatorId: string | null,
  productId: string | null,
): UseQueryResult<StorefrontProduct | null, Error> {
  return useQuery<StorefrontProduct | null>({
    queryKey: queryKeys.publicProduct(productId ?? ''),
    queryFn: () => fetchProductForStorefront(creatorId as string, productId as string),
    enabled: Boolean(creatorId && productId),
    refetchOnWindowFocus: true,
  })
}

export function usePublicSession(
  creatorId: string | null,
  sessionId: string | null,
): UseQueryResult<StorefrontSession | null, Error> {
  return useQuery<StorefrontSession | null>({
    queryKey: queryKeys.publicSession(sessionId ?? ''),
    queryFn: () => fetchSessionForStorefront(creatorId as string, sessionId as string),
    enabled: Boolean(creatorId && sessionId),
    refetchOnWindowFocus: true,
  })
}

export function usePublicSlots(sessionId: string | null): UseQueryResult<SessionSlot[], Error> {
  return useQuery<SessionSlot[]>({
    queryKey: queryKeys.slots(sessionId),
    queryFn: () => fetchAvailableSlots(sessionId as string),
    enabled: Boolean(sessionId),
  })
}
