import { CalendarDays, ShieldCheck } from 'lucide-react'
import { Amount } from '../../../components/ui/Amount'
import { formatDateTime } from '../../../lib/format'
import type { CheckoutItemSummary } from '../../../lib/types'

interface OrderSummaryCardProps {
  item: CheckoutItemSummary
}

export function OrderSummaryCard({ item }: OrderSummaryCardProps) {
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
          <h2 className="mt-0.5 truncate text-base font-semibold leading-6 tracking-tight text-foreground">{item.title}</h2>
          {item.creator_username ? (
            <p className="truncate text-sm leading-5 text-muted">@{item.creator_username}</p>
          ) : null}
        </div>
        <Amount value={item.price} className="text-base font-semibold leading-6" />
      </div>

      {item.slot ? (
        <div className="flex items-center gap-2 border-t border-separator bg-surface-secondary px-4 py-3 text-sm leading-5 sm:px-5">
          <CalendarDays className="size-4 shrink-0 text-muted" aria-hidden="true" />
          <span className="text-foreground">{formatDateTime(item.slot.start_time)}</span>
        </div>
      ) : null}

      <div className="border-t border-separator px-4 py-3 sm:px-5">
        <div className="flex items-center justify-between text-sm leading-5">
          <span className="text-muted">Total to pay</span>
          <Amount value={item.price} className="text-base font-semibold leading-6" />
        </div>
        <p className="mt-1 text-xs leading-4 text-muted">
          You pay exactly this amount — no extra charges. Verified secure payment via Razorpay.
        </p>
      </div>
    </section>
  )
}
