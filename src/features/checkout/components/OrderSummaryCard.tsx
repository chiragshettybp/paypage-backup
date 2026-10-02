import { CalendarDays, ShieldCheck } from 'lucide-react'
import { Amount } from '../../../components/ui/Amount'
import { formatDateTime, formatInrWhole } from '../../../lib/format'
import {
  formatPricingMode,
  getSuggestedPrice,
  parseMoney,
  toPricingConfig,
} from '../../../lib/pricing'
import type { CheckoutItemSummary } from '../../../lib/types'

interface OrderSummaryCardProps {
  item: CheckoutItemSummary
  /**
   * The customer's chosen contribution, as typed text. Only read for
   * `customer_decides` pricing; a fixed price always shows the configured
   * amount. `undefined` means "nothing chosen yet".
   */
  selectedAmount?: string | null
  /** What the server will actually charge, in rupees. `null` = not payable yet. */
  finalAmount?: number | null
}

export function OrderSummaryCard({
  item,
  selectedAmount,
  finalAmount,
}: OrderSummaryCardProps) {
  const config = toPricingConfig(item)
  const suggestion = getSuggestedPrice(config)

  // Prefer the server-authoritative amount; fall back to resolving the typed
  // value locally so the summary updates live while the customer chooses.
  const resolved =
    finalAmount ?? (config.type === 'customer_decides' ? parseMoney(selectedAmount ?? '') : config.fixedPrice)
  const isFree = resolved !== null && resolved === 0
  const awaitingChoice = config.type === 'customer_decides' && resolved === null

  return (
    <section className="overflow-hidden rounded-xl border border-border bg-surface shadow-sm">
      <div className="flex items-start gap-4 p-4 sm:p-5">
        {item.thumbnail_url ? (
          <img
            src={item.thumbnail_url}
            alt=""
            className="size-16 shrink-0 rounded-lg border border-border object-cover"
            loading="lazy"
          />
        ) : (
          <span className="inline-flex size-16 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent-soft-foreground">
            {item.slot ? (
              <CalendarDays className="size-6" aria-hidden="true" />
            ) : (
              <ShieldCheck className="size-6" aria-hidden="true" />
            )}
          </span>
        )}
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium uppercase leading-4 tracking-wider text-muted">
            {item.slot ? '1:1 session' : 'Digital product'}
          </p>
          <h2 className="mt-0.5 truncate text-base font-semibold leading-6 tracking-tight text-foreground">
            {item.title}
          </h2>
          {item.creator_username ? (
            <p className="truncate text-sm leading-5 text-muted">@{item.creator_username}</p>
          ) : null}
          {config.type === 'customer_decides' ? (
            <p className="mt-0.5 text-xs leading-4 text-muted">
              {formatPricingMode(config)}
              {suggestion !== null && suggestion > 0 ? ` · Suggested ${formatInrWhole(suggestion)}` : ''}
            </p>
          ) : null}
        </div>
        <span className="shrink-0 text-base font-semibold leading-6 text-foreground">
          {awaitingChoice ? (
            <span className="text-muted">Choose an amount</span>
          ) : isFree ? (
            'Free'
          ) : (
            <Amount value={resolved} />
          )}
        </span>
      </div>

      {item.slot ? (
        <div className="flex items-center gap-2 border-t border-separator bg-surface-secondary px-4 py-3 text-sm leading-5 sm:px-5">
          <CalendarDays className="size-4 shrink-0 text-muted" aria-hidden="true" />
          <span className="text-foreground">{formatDateTime(item.slot.start_time)}</span>
        </div>
      ) : null}

      <div className="border-t border-separator px-4 py-3 sm:px-5">
        <div className="flex items-center justify-between text-sm leading-5">
          <span className="text-muted">{isFree ? 'Total' : 'Total to pay'}</span>
          <span className="text-base font-semibold leading-6 text-foreground">
            {awaitingChoice ? (
              <span className="text-base font-normal text-muted">—</span>
            ) : isFree ? (
              'Free'
            ) : (
              <Amount value={resolved} />
            )}
          </span>
        </div>
        <p className="mt-1 text-xs leading-4 text-muted">
          {isFree
            ? 'No payment needed — you’ll get instant access once you confirm.'
            : 'You pay exactly this amount — no extra charges. Verified secure payment via Razorpay.'}
        </p>
      </div>
    </section>
  )
}