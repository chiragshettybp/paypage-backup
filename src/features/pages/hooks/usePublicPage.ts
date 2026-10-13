import { useQuery, type UseQueryResult } from '@tanstack/react-query'
import {
  fetchActiveSessionsByCreator,
  fetchPublishedPageCustomization,
  fetchPublishedProductsByCreator,
} from '../../../lib/api'
import { queryKeys } from '../../../lib/queryClient'
import type { RelatedItem } from '../render/PageRenderer'
import type { PageEntityType, PublishedPageCustomization } from '../../../lib/types'

/** The published design for a public detail page; null means "use the default layout". */
export function usePublishedPageCustomization(
  entityType: PageEntityType,
  entityId: string | null,
): UseQueryResult<PublishedPageCustomization | null, Error> {
  return useQuery<PublishedPageCustomization | null>({
    queryKey: queryKeys.publicPageCustomization(entityType, entityId ?? ''),
    queryFn: () => fetchPublishedPageCustomization(entityType, entityId as string),
    enabled: Boolean(entityId),
    refetchOnWindowFocus: true,
  })
}

/**
 * Other live items by the same creator, used by the "related items" section.
 * Only fetched when a renderer actually needs it.
 */
export function useRelatedPublicItems(
  creatorId: string | null,
  entityType: PageEntityType,
  entityId: string,
  enabled: boolean,
): UseQueryResult<RelatedItem[], Error> {
  return useQuery<RelatedItem[]>({
    queryKey: ['page-related', creatorId, entityType, entityId] as const,
    queryFn: async () => {
      const [products, sessions] = await Promise.all([
        fetchPublishedProductsByCreator(creatorId as string),
        fetchActiveSessionsByCreator(creatorId as string),
      ])
      const items: RelatedItem[] = []
      for (const product of products) {
        if (entityType === 'product' && product.id === entityId) continue
        items.push({
          id: product.id,
          title: product.title,
          entityType: 'product',
          price: product.price,
          pricingType: product.pricing_type,
          minimumPrice: product.minimum_price,
          suggestedPrice: product.suggested_price,
          thumbnailUrl: product.thumbnail_url,
        })
      }
      for (const session of sessions) {
        if (entityType === 'session' && session.id === entityId) continue
        items.push({
          id: session.id,
          title: session.title,
          entityType: 'session',
          price: session.price,
          pricingType: session.pricing_type,
          minimumPrice: session.minimum_price,
          suggestedPrice: session.suggested_price,
        })
      }
      return items
    },
    enabled: Boolean(creatorId) && enabled,
  })
}
