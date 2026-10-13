import { formatInrWhole } from '../../lib/format'
import {
  getCompareAtPrice,
  getDisplayPrice,
  getDiscountPercent,
  getSellingPrice,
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
   * Also render a valid compare-at (original) price struck through next to the
   * selling price, plus the discount it implies. Hidden automatically when the
   * comparison price is missing, invalid or not a real discount.
   */
  showCompareAt?: boolean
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
 *   fixed 199                    -> ₹199
 *   fixed 0                      -> Free
 *   customer_decides min 199     -> From ₹199
 *   customer_decides min 0       -> Pay what you want
 */
export function PricingLabel({
  fields,
  size = 'md',
  showSuggestion = false,
  showCompareAt = false,
  color,
  className,
}: PricingLabelProps) {
  const config = toPricingConfig(fields)
  const suggestion = showSuggestion ? getSuggestedPrice(config) : null
  const showHint = config.type === 'customer_decides' && suggestion !== null && suggestion > 0
  const valueStyle = color ? { color } : undefined

  // Only a genuine discount is ever shown; getCompareAtPrice already rejects a
  // missing, negative or non-discounted value.
  const compareAt = showCompareAt ? getCompareAtPrice(config) : null
  const sellingPrice = getSellingPrice(config)
  const discount = compareAt !== null ? getDiscountPercent(sellingPrice, compareAt) : null

  return (
    <span className={cn('inline-flex flex-col items-start', className)}>
      {compareAt !== null ? (
        <span className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          {/* Screen readers get the full "original, now" sentence; the strikethrough
              element itself is presentational and not announced as a price. */}
          <span className="sr-only">Original price {formatInrWhole(compareAt)}, now </span>
          <s className={cn('font-medium tabular-nums text-muted', hintClass[size])}>
            {formatInrWhole(compareAt)}
          </s>
          <span
            className={cn('tabular-nums', color ? undefined : 'text-foreground', sizeClass[size])}
            style={valueStyle}
          >
            {getDisplayPrice(config)}
          </span>
          {discount !== null ? (
            <span
              className={cn('font-semibold', color ? undefined : 'text-foreground', hintClass[size])}
              style={valueStyle}
            >
              {discount}% off
            </span>
          ) : null}
        </span>
      ) : (
        <span
          className={cn('tabular-nums', color ? undefined : 'text-foreground', sizeClass[size])}
          style={valueStyle}
        >
          {getDisplayPrice(config)}
        </span>
      )}
      {showHint ? (
        <span className={cn('font-medium', color ? undefined : 'text-muted', hintClass[size])}>
          Suggested {formatInrWhole(toAmount(suggestion))}
        </span>
      ) : null}
    </span>
  )
}
