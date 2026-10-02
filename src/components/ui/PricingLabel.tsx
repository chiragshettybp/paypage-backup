import { formatInrWhole } from '../../lib/format'
import {
  getDisplayPrice,
  getSuggestedPrice,
  toAmount,
  toPricingConfig,
  type PricingFields,
} from '../../lib/pricing'
import { cn } from '../../lib/utils'

type PricingLabelSize = 'sm' | 'md' | 'lg'

interface PricingLabelProps {
  /** Accepts a Product, Session, StorefrontProduct, ... directly. */
  fields: PricingFields
  size?: PricingLabelSize
  /** Also show the creator's suggestion (detail pages, admin rows). */
  showSuggestion?: boolean
  /**
   * Overrides the theme text colour, for surfaces (the storefront) that style
   * text with their own CSS variables instead of the dashboard tokens.
   */
  color?: string
  className?: string
}

const sizeClass: Record<PricingLabelSize, string> = {
  sm: 'text-sm font-semibold',
  md: 'text-base font-semibold',
  lg: 'text-2xl font-bold tracking-tight',
}

const hintClass: Record<PricingLabelSize, string> = {
  sm: 'text-[11px]',
  md: 'text-xs',
  lg: 'text-sm',
}

/**
 * The ONE component that renders a price.
 *
 * Every product/session surface passes its row straight in, so a price can
 * never be formatted differently in two places:
 *
 *   fixed 199                    -> Rs 199
 *   fixed 0                      -> Free
 *   customer_decides min 199     -> From Rs 199
 *   customer_decides min 0       -> Pay what you like
 */
export function PricingLabel({
  fields,
  size = 'md',
  showSuggestion = false,
  color,
  className,
}: PricingLabelProps) {
  const config = toPricingConfig(fields)
  const suggestion = showSuggestion ? getSuggestedPrice(config) : null
  const showHint = config.type === 'customer_decides' && suggestion !== null && suggestion > 0
  const valueStyle = color ? { color } : undefined

  return (
    <span className={cn('inline-flex flex-col items-start', className)}>
      <span
        className={cn('tabular-nums', color ? undefined : 'text-foreground', sizeClass[size])}
        style={valueStyle}
      >
        {getDisplayPrice(config)}
      </span>
      {showHint ? (
        <span className={cn('font-medium', color ? undefined : 'text-muted', hintClass[size])}>
          Suggested {formatInrWhole(toAmount(suggestion))}
        </span>
      ) : null}
    </span>
  )
}
