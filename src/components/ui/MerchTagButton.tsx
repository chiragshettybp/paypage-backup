import type { ReactNode } from 'react'
import { Star, TrendingUp } from 'lucide-react'
import { cn } from '../../lib/utils'
import type { MerchTagKey } from '../../lib/api'

export interface MerchTagButtonProps {
  tag: MerchTagKey
  active: boolean
  pending: boolean
  onToggle: () => void
  size?: 'sm' | 'md'
}

const SIZES = {
  sm: 'min-h-8 gap-1 px-2.5 py-1 text-[11px] leading-4',
  md: 'min-h-9 gap-1.5 px-3 py-1.5 text-xs leading-4',
} as const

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
export function MerchTagButton({ tag, active, pending, onToggle, size = 'md' }: MerchTagButtonProps) {
  const label = LABELS[tag]
  return (
    <button
      type="button"
      aria-pressed={active}
      disabled={pending}
      title={`${active ? 'Remove' : 'Add'} ${label} tag`}
      onClick={onToggle}
      className={cn(
        'transition-standard inline-flex items-center rounded-full border font-semibold shadow-xs press-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transform-none',
        SIZES[size],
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