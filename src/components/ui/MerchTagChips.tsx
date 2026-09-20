import { Star, TrendingUp } from 'lucide-react'
import type { MerchTagKey } from '../../lib/api'

export interface MerchTagChipsProps {
  isFeatured?: boolean
  isBestseller?: boolean
}

const ICONS: Record<MerchTagKey, React.ReactNode> = {
  is_featured: <Star className="size-3.5" aria-hidden="true" />,
  is_bestseller: <TrendingUp className="size-3.5" aria-hidden="true" />,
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
        <span className="inline-flex min-h-7 items-center gap-1.5 rounded-full border border-brand-600 bg-brand-500 px-2.5 py-1 text-xs font-semibold leading-4 text-brand-950 shadow-xs">
          {ICONS.is_featured}
          Featured
        </span>
      ) : null}
      {isBestseller ? (
        <span className="inline-flex min-h-7 items-center gap-1.5 rounded-full border border-brand-600 bg-brand-500 px-2.5 py-1 text-xs font-semibold leading-4 text-brand-950 shadow-xs">
          {ICONS.is_bestseller}
          Bestseller
        </span>
      ) : null}
    </span>
  )
}