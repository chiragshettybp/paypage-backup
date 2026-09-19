import { useQuery, type UseQueryResult } from '@tanstack/react-query'
import { fetchPlatformSettings } from '../lib/api'
import { queryKeys } from '../lib/queryClient'
import type { PlatformSettings } from '../lib/types'

export function usePlatformSettings(): UseQueryResult<PlatformSettings, Error> {
  return useQuery<PlatformSettings>({
    queryKey: queryKeys.settings,
    queryFn: fetchPlatformSettings,
  })
}
