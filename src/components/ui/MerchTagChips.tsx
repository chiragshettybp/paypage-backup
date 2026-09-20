import { Star, TrendingUp } from 'lucide-react'
import type { MerchTagKey } from '../../lib/api'

export interface MerchTagChipsProps {
  isFeatured?: boolean
  isBestseller?: boolean
}

const ICONS: Record<MerchTagKey, React.ReactNode> = {
  is_featured: <Star className="size-3" aria-hidden="true" />,
  is_bestseller: <TrendingUp className="size-3" aria-hidden="true" />,
}

/**
 * Read-only marketing-tag chips (Featured / Bestseller) shown on edit pages.
 * Tag management happens on the list rows; this is context, not a control.
 */
export function MerchTagChips({ isFeatured, isBestseller }: MerchTagChipsProps) {
  if (!isFeatured && !isBestseller) return null
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      {isFeatured ? (
        <span className="inline-flex items-center gap-1 rounded-full border border-brand-600 bg-brand-500 px-2 py-0.5 text-[11px] font-semibold text-brand-950">
          {ICONS.is_featured}
          Featured
        </span>
      ) : null}
      {isBestseller ? (
        <span className="inline-flex items-center gap-1 rounded-full border border-brand-600 bg-brand-500 px-2 py-0.5 text-[11px] font-semibold text-brand-950">
          {ICONS.is_bestseller}
          Bestseller
        </span>
      ) : null}
    </span>
  )
}