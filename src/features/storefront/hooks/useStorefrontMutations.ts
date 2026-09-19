import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../../../hooks/useAuth'
import { saveStorefront } from '../../../lib/api'
import { queryKeys } from '../../../lib/queryClient'
import type { CreatorStorefront, StorefrontConfig } from '../../../lib/types'

export interface SaveStorefrontInput {
  config: StorefrontConfig
  publish: boolean
}

export function useSaveStorefront() {
  const { user, profile } = useAuth()
  const client = useQueryClient()
  const userId = user?.id ?? null
  const username = profile?.username ?? null

  return useMutation({
    mutationFn: (input: SaveStorefrontInput) => saveStorefront(input),
    onSuccess: (data: CreatorStorefront) => {
      client.setQueryData(queryKeys.myStorefront(userId), data)
      client.invalidateQueries({ queryKey: queryKeys.myStorefront(userId) })
      if (username) {
        client.invalidateQueries({ queryKey: queryKeys.storefront(username) })
        client.invalidateQueries({ queryKey: queryKeys.storefrontHeader(username) })
      }
    },
  })
}
