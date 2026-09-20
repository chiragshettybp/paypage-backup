import type { ReactNode } from 'react'
import { Star, TrendingUp } from 'lucide-react'
import { cn } from '../../lib/utils'
import type { MerchTagKey } from '../../lib/api'

export interface MerchTagButtonProps {
  tag: MerchTagKey
  active: boolean
  pending: boolean
  onToggle: () => void
}

const ICONS: Record<MerchTagKey, ReactNode> = {
  is_featured: <Star className="size-3.5" aria-hidden="true" />,
  is_bestseller: <TrendingUp className="size-3.5" aria-hidden="true" />,
}

const LABELS: Record<MerchTagKey, string> = {
  is_featured: 'Featured',
  is_bestseller: 'Bestseller',
}

/**
 * Creator tag toggle shown on product/session rows. Active state uses the
 * brand yellow; the button is a plain boolean press (aria-pressed), never part
 * of a larger form, so it can live safely next to status actions.
 */
export function MerchTagButton({ tag, active, pending, onToggle }: MerchTagButtonProps) {
  const label = LABELS[tag]
  return (
    <button
      type="button"
      aria-pressed={active}
      disabled={pending}
      title={`${active ? 'Remove' : 'Add'} ${label} tag`}
      onClick={onToggle}
      className={cn(
        'inline-flex min-h-7 items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold leading-4 shadow-xs transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:opacity-50',
        active
          ? 'border-brand-600 bg-brand-500 text-brand-950'
          : 'border-border bg-surface text-muted hover:border-brand-300 hover:text-brand-800',
      )}
    >
      {ICONS[tag]}
      {label}
    </button>
  )
}