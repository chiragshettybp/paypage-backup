import { Star, TrendingUp } from 'lucide-react'
import type { ReactNode } from 'react'

export interface StorefrontMerchBadgesProps {
  featured?: boolean
  bestseller?: boolean
  className?: string
}

const ICONS: Record<'featured' | 'bestseller', ReactNode> = {
  featured: <Star className="size-2.5" aria-hidden="true" />,
  bestseller: <TrendingUp className="size-2.5" aria-hidden="true" />,
}

/**
 * Featured / Bestseller marketing chips rendered on storefront cards. They use
 * the creator's theme badge tokens, so they blend with any storefront theme.
 * Returns null when no tag is set, so cards stay unchanged for untagged items.
 */
export function StorefrontMerchBadges({ featured, bestseller, className }: StorefrontMerchBadgesProps) {
  if (!featured && !bestseller) return null

  const chips = (
    <>
      {featured ? (
        <span
          className="inline-flex items-center gap-1 rounded-full px-2 py-[2px] text-[9px] font-bold uppercase leading-none tracking-wide"
          style={{ backgroundColor: 'var(--storefront-badge-bg, #fef004)', color: 'var(--storefront-badge-text, #0b0b0f)' }}
        >
          {ICONS.featured}
          Featured
        </span>
      ) : null}
      {bestseller ? (
        <span
          className="inline-flex items-center gap-1 rounded-full px-2 py-[2px] text-[9px] font-bold uppercase leading-none tracking-wide"
          style={{ backgroundColor: 'var(--storefront-badge-bg, #fef004)', color: 'var(--storefront-badge-text, #0b0b0f)' }}
        >
          {ICONS.bestseller}
          Best
        </span>
      ) : null}
    </>
  )

  if (className) return <div className={className}>{chips}</div>
  return <>{chips}</>
}