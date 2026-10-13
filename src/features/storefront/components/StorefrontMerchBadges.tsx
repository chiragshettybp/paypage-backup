import { Star, TrendingUp } from 'lucide-react'
import type { ReactNode } from 'react'
import { StorefrontBadgeImages } from '../../../components/ui/StorefrontBadgeImages'
import type { StorefrontBadgeId } from '../../../lib/types'

export interface StorefrontMerchBadgesProps {
  featured?: boolean
  bestseller?: boolean
  /**
   * `chip` (default) paints the theme-coloured text chips used on storefront
   * cards. `image` renders the catalogue badge artwork, used on the detail
   * pages. Cards deliberately stay on `chip`.
   */
  variant?: 'chip' | 'image'
  className?: string
}

const ICONS: Record<'featured' | 'bestseller', ReactNode> = {
  featured: <Star className="size-3" aria-hidden="true" />,
  bestseller: <TrendingUp className="size-3" aria-hidden="true" />,
}

function merchBadgeIds(featured?: boolean, bestseller?: boolean): StorefrontBadgeId[] {
  const ids: StorefrontBadgeId[] = []
  if (featured) ids.push('featured')
  if (bestseller) ids.push('bestseller')
  return ids
}

/**
 * Featured / Bestseller marketing marks for a product or session. Two skins,
 * one source of truth for which marks are set:
 *  - `chip`  — text chips themed by the creator's badge tokens (storefront cards).
 *  - `image` — the shared catalogue artwork (product/session detail pages).
 * Returns null when no tag is set, so untagged items render unchanged.
 */
export function StorefrontMerchBadges({ featured, bestseller, variant = 'chip', className }: StorefrontMerchBadgesProps) {
  if (!featured && !bestseller) return null

  if (variant === 'image') {
    return <StorefrontBadgeImages ids={merchBadgeIds(featured, bestseller)} className={className} />
  }

  const chips = (
    <>
      {featured ? (
        <span
          className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-[11px] font-bold uppercase leading-none tracking-wide"
          style={{ backgroundColor: 'var(--storefront-badge-bg, #fef004)', color: 'var(--storefront-badge-text, #0b0b0f)' }}
        >
          {ICONS.featured}
          Featured
        </span>
      ) : null}
      {bestseller ? (
        <span
          className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-[11px] font-bold uppercase leading-none tracking-wide"
          style={{ backgroundColor: 'var(--storefront-badge-bg, #fef004)', color: 'var(--storefront-badge-text, #0b0b0f)' }}
        >
          {ICONS.bestseller}
          Bestseller
        </span>
      ) : null}
    </>
  )

  if (className) return <div className={className}>{chips}</div>
  return <>{chips}</>
}
