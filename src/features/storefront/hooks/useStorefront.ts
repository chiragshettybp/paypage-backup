import { useQuery, type UseQueryResult } from '@tanstack/react-query'
import { fetchStorefront, fetchStorefrontHeader } from '../../../lib/api'
import { queryKeys } from '../../../lib/queryClient'
import type { PublicStorefront, StorefrontConfig, StorefrontProfile } from '../../../lib/types'

export interface StorefrontHeader {
  profile: StorefrontProfile
  config: StorefrontConfig | null
}

export function useStorefront(
  username: string | null,
): UseQueryResult<PublicStorefront | null, Error> {
  return useQuery<PublicStorefront | null>({
    queryKey: queryKeys.storefront(username ?? ''),
    queryFn: () => fetchStorefront(username as string),
    enabled: Boolean(username),
    refetchOnWindowFocus: true,
  })
}

export function useStorefrontHeader(
  username: string | null,
): UseQueryResult<StorefrontHeader | null, Error> {
  return useQuery<StorefrontHeader | null>({
    queryKey: queryKeys.storefrontHeader(username ?? ''),
    queryFn: () => fetchStorefrontHeader(username as string),
    enabled: Boolean(username),
    refetchOnWindowFocus: true,
  })
}
