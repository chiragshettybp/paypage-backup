import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { useAuth } from '../../../hooks/useAuth'
import {
  fetchPageCustomization,
  fetchPageCustomizations,
  savePageCustomization,
  type SavePageCustomizationInput,
} from '../../../lib/api'
import { queryKeys } from '../../../lib/queryClient'
import type { PageCustomization, PageCustomizationSummary, PageEntityType } from '../../../lib/types'

/** Every page-customization query this surface owns, for precise invalidation. */
export function invalidatePageCustomizations(
  client: QueryClient,
  entityType: PageEntityType,
  entityId: string | null,
  userId: string | null,
) {
  void client.invalidateQueries({ queryKey: queryKeys.pageCustomizationList(userId) })
  if (entityId) {
    void client.invalidateQueries({ queryKey: queryKeys.pageCustomization(entityType, entityId, userId) })
    void client.invalidateQueries({ queryKey: queryKeys.publicPageCustomization(entityType, entityId) })
  }
}

export function usePageCustomizationList() {
  const { user } = useAuth()
  const userId = user?.id ?? null
  return useQuery<PageCustomizationSummary[], Error>({
    queryKey: queryKeys.pageCustomizationList(userId),
    queryFn: () => fetchPageCustomizations(userId as string),
    enabled: Boolean(userId),
  })
}

export function usePageCustomization(entityType: PageEntityType, entityId: string | undefined) {
  const { user } = useAuth()
  const userId = user?.id ?? null
  return useQuery<PageCustomization | null, Error>({
    queryKey: queryKeys.pageCustomization(entityType, entityId ?? '', userId),
    queryFn: () => fetchPageCustomization(entityType, entityId as string, userId as string),
    enabled: Boolean(userId && entityId),
  })
}

export function useSavePageCustomization() {
  const client = useQueryClient()
  const { user } = useAuth()
  const userId = user?.id ?? null
  return useMutation<PageCustomization | null, Error, SavePageCustomizationInput>({
    mutationFn: (input: SavePageCustomizationInput) => savePageCustomization(input),
    onSuccess: (_data: PageCustomization | null, input: SavePageCustomizationInput) => {
      invalidatePageCustomizations(client, input.entityType, input.entityId, userId)
    },
  })
}
