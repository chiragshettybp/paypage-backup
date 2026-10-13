import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { ArrowRight } from 'lucide-react'
import { PricingLabel } from '../../../components/ui/PricingLabel'
import type { PricingFields } from '../../../lib/pricing'
import { cn } from '../../../lib/utils'

export interface StickyPurchaseBarProps {
  /**
   * Authoritative pricing read straight off the product/session row. The bar is
   * a presentation layer only — `getCheckoutAmount` on the server remains the
   * single authority on what the buyer is charged.
   */
  priceFields: PricingFields
  /** Small label above the amount. Defaults to "Amount total". */
  amountLabel?: string
  /**
   * Optional extra line under the amount. Products leave it out; a session uses
   * it for the chosen slot and a way to change it. It is a plain slot so the bar
   * never grows session-specific logic.
   */
  detail?: ReactNode
  /** The product/session-specific action label (never a currency amount). */
  ctaLabel: string
  /** Optional muted line under the CTA (e.g. the preview-only notice). */
  note?: string | null
  isDisabled?: boolean
  isPending?: boolean
  onPurchase: () => void
  /**
   * The `--page-*` custom properties the bar inherits, so a sticky bar and the
   * page above it can never drift apart thematically.
   */
  themeVars?: Record<string, string>
  /** Reports the bar's real height so the page can reserve matching padding. */
  onHeightChange?: (height: number) => void
  /**
   * How the bar is pinned. `fixed` (default) is correct on the public page,
   * where it hugs the viewport. The Page Studio device preview passes
   * `absolute` so the bar is positioned against the simulated phone screen
   * (its `relative` ancestor) instead of escaping to the browser viewport.
   */
  position?: 'fixed' | 'absolute'
  className?: string
}

/**
 * The fixed mobile purchase bar shown on a public digital product page.
 *
 * It is deliberately a thin shell: the label and the amounts come from the
 * product row (never invented), the callback is the existing checkout entry
 * point, and nothing here can change what a buyer pays.
 *
 * Hidden once its container reaches desktop width (cq-lg) where the in-page CTA
 * is used instead — the same rule on the public page (no container ancestor, so
 * cq-lg resolves against the viewport) and inside the bounded device preview.
 *
 * The bar uses `position: fixed` but its inner container matches the page's
 * content container exactly (`mx-auto max-w-5xl px-4 cq-sm:px-6`) so it aligns
 * perfectly with the product content above it.
 */
export function StickyPurchaseBar({
  priceFields,
  amountLabel = 'Amount total',
  detail,
  ctaLabel,
  note,
  isDisabled = false,
  isPending = false,
  onPurchase,
  themeVars,
  onHeightChange,
  position = 'fixed',
  className,
}: StickyPurchaseBarProps) {
  const ref = useRef<HTMLDivElement | null>(null)
  const [reduced] = useState(() =>
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  )

  // Report the real height so the page can reserve exactly that much padding.
  // Measured in a layout effect (not a passive one) so the reserved space lands
  // before paint and the bar never overlaps content for a frame.
  //
  // `offsetHeight` (not `getBoundingClientRect`) is used deliberately: it is a
  // layout value, so it stays correct inside the Page Studio device preview
  // where the whole frame is CSS-transformed (scaled) to fit the editor column.
  useLayoutEffect(() => {
    const node = ref.current
    if (!node || !onHeightChange) return
    const reportHeight = () => onHeightChange(node.offsetHeight)
    reportHeight()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => {
      // offsetHeight includes padding + border, matching the bar's box.
      reportHeight()
    })
    observer.observe(node)
    return () => observer.disconnect()
  }, [onHeightChange])

  // Keep the visual viewport (mobile browser chrome) in sync: the bar is pinned
  // with `position: fixed`, so recomputing on resize is what keeps it glued to
  // the bottom as the toolbar shows and hides.
  useEffect(() => {
    const node = ref.current
    if (!node || !onHeightChange) return
    const report = () => onHeightChange(node.offsetHeight)
    window.addEventListener('resize', report)
    return () => window.removeEventListener('resize', report)
  }, [onHeightChange])

  const style: CSSProperties = {
    ...(themeVars ?? {}),
    background: 'var(--page-surface)',
    borderColor: 'var(--page-border-color)',
    color: 'var(--page-text)',
    // Balanced bottom padding: comfortable base, always at least the device's
    // safe-area inset so home-indicator devices never clip the notice.
    paddingBottom: 'max(0.875rem, env(safe-area-inset-bottom))',
  }

  const isOff = isDisabled || isPending

  return (
    <div
      ref={ref}
      className={cn(
        position === 'absolute' ? 'absolute' : 'fixed',
        'inset-x-0 bottom-0 z-30 border-t cq-lg:hidden',
        // Rounded top corners only: the bottom edges stay square so the bar
        // sits flush with the viewport / preview-container bottom edge.
        'rounded-t-[1.5rem] cq-sm:rounded-t-[1.75rem]',
        className,
      )}
      style={style}
      role="region"
      aria-label="Purchase"
    >
      {/* Inner container matches the page's content container exactly:
          mx-auto max-w-5xl px-4 sm:px-6 */}
      <div className="mx-auto w-full max-w-5xl px-4 pt-4 cq-sm:px-6 cq-sm:pt-5 space-y-3" data-testid="sticky-purchase-bar">
        <div className="flex flex-col gap-1">
          <span className="text-[11px] font-medium leading-4 text-[color:var(--page-muted)]">{amountLabel}</span>
          <PricingLabel fields={priceFields} size="md" showCompareAt color="var(--page-text)" />
          {detail ? <div className="pt-0.5">{detail}</div> : null}
        </div>
        <button
          type="button"
          onClick={onPurchase}
          disabled={isOff}
          aria-busy={isPending || undefined}
          className={cn(
            'relative overflow-hidden flex min-h-12 w-full items-center justify-center gap-2 px-5 text-sm font-bold uppercase tracking-wide focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--page-primary)] motion-reduce:transition-none',
            isOff && 'cursor-not-allowed opacity-60',
            !isOff && 'shiny-button',
          )}
          style={{
            background: 'var(--page-btn-bg)',
            color: 'var(--page-btn-text)',
            border: '1px solid var(--page-btn-border)',
            borderRadius: 'var(--page-btn-radius)',
          }}
        >
          {isPending ? 'Redirecting…' : ctaLabel}
          <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
        </button>
        {note ? (
          <p className={cn('text-center text-[11px] leading-4 text-[color:var(--page-muted)]', reduced && 'motion-safe:animate-none')}>
            {note}
          </p>
        ) : null}
      </div>
    </div>
  )
}
