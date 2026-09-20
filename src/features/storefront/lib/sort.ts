import type { StorefrontProduct, StorefrontSession } from '../../../lib/types'

/**
 * Storefront priority for creator marketing tags.
 * Featured (0) ranks above Bestseller (1); untagged items (2) sort last.
 */
export function tagRank(item: { is_featured?: boolean; is_bestseller?: boolean }): number {
  if (item.is_featured) return 0
  if (item.is_bestseller) return 1
  return 2
}

function createdAtDesc(a: { created_at?: string }, b: { created_at?: string }): number {
  return String(b.created_at ?? '').localeCompare(String(a.created_at ?? ''))
}

/**
 * Sorts storefront products: tagged items first (Featured → Bestseller), then
 * newest first. The same sorter backs the public storefront and the builder
 * preview, so both surfaces always agree on ordering.
 */
export function sortStorefrontProducts(items: StorefrontProduct[]): StorefrontProduct[] {
  return [...items].sort((a, b) => tagRank(a) - tagRank(b) || createdAtDesc(a, b))
}

/**
 * Sorts storefront sessions: tagged items first (Featured → Bestseller), then
 * newest first. Shared by the public storefront and the builder preview.
 */
export function sortStorefrontSessions(items: StorefrontSession[]): StorefrontSession[] {
  return [...items].sort((a, b) => tagRank(a) - tagRank(b) || createdAtDesc(a, b))
}