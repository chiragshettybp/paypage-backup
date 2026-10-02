import { Activity, CalendarCheck, Receipt, Wallet } from 'lucide-react'
import { Link } from 'react-router-dom'
import { EmptyState } from '../../../components/ui/EmptyState'
import { StatusPill } from '../../../components/ui/StatusPill'
import { timeAgo } from '../../../lib/format'
import { formatPaidAmount, formatPricingMode, toPricingConfig } from '../../../lib/pricing'
import { bookingStatusMeta, ledgerTypeMeta, orderStatusMeta } from '../../finance/lib/status'
import type { Booking, LedgerEntry, Order } from '../../../lib/types'

interface ActivityItem {
  id: string
  title: string
  subtitle?: string
  amountDisplay: string
  pricingHint?: string
  created_at: string
  statusTone: 'green' | 'amber' | 'red' | 'blue' | 'slate'
  statusLabel: string
  icon: typeof Activity
}

interface RecentActivityProps {
  orders: Order[]
  bookings: Booking[]
  ledger: LedgerEntry[]
}

const LEDGER_LABELS = ledgerTypeMeta

function buildItems({ orders, bookings, ledger }: RecentActivityProps): ActivityItem[] {
  const items: ActivityItem[] = [
    ...orders.map((order) => {
      const meta = orderStatusMeta(order.status)
      return {
        id: `order-${order.id}`,
        title: 'Product order',
        subtitle: order.buyer_name,
        amountDisplay: formatPaidAmount(order.gross_amount),
        pricingHint: order.pricing_type === 'customer_decides' ? formatPricingMode(toPricingConfig(order)) : undefined,
        created_at: order.created_at,
        statusTone: meta.tone,
        statusLabel: meta.label,
        icon: Receipt,
      }
    }),
    ...bookings.map((booking) => {
      const meta = bookingStatusMeta(booking.status)
      return {
        id: `booking-${booking.id}`,
        title: 'Session booking',
        subtitle: booking.buyer_name,
        amountDisplay: formatPaidAmount(booking.gross_amount),
        pricingHint: booking.pricing_type === 'customer_decides' ? formatPricingMode(toPricingConfig(booking)) : undefined,
        created_at: booking.created_at,
        statusTone: meta.tone,
        statusLabel: meta.label,
        icon: CalendarCheck,
      }
    }),
    ...ledger.map((entry) => {
      const meta = LEDGER_LABELS(entry.type)
      return {
        id: `ledger-${entry.id}`,
        title: meta.label,
        subtitle: undefined,
        amountDisplay: formatPaidAmount(entry.amount),
        created_at: entry.created_at,
        statusTone: meta.tone,
        statusLabel: meta.label,
        icon: Wallet,
      }
    }),
  ]

  return items
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    .slice(0, 6)
}

export function RecentActivity(props: RecentActivityProps) {
  const items = buildItems(props)

  if (items.length === 0) {
    return (
      <EmptyState
        icon={Activity}
        title="No activity yet"
        description="Orders, bookings and transactions will show up here as soon as they happen."
      />
    )
  }

  return (
    <div className="overflow-hidden rounded-xl border border-border bg-surface shadow-sm">
      <ul className="divide-y divide-separator">
      {items.map((item) => {
        const Icon = item.icon
        return (
          <li key={item.id} className="flex items-center gap-3 px-4 py-3">
            <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl bg-surface-secondary text-muted">
              <Icon className="size-4" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-foreground">{item.title}</p>
              {item.subtitle ? <p className="truncate text-xs text-muted">{item.subtitle}</p> : null}
              <StatusPill tone={item.statusTone} label={item.statusLabel} />
            </div>
            <div className="flex shrink-0 flex-col items-end gap-0.5">
              <span className="text-sm font-semibold text-foreground">{item.amountDisplay}</span>
              {item.pricingHint ? <span className="text-[10px] text-muted">{item.pricingHint}</span> : null}
              <span className="text-xs text-muted">{timeAgo(item.created_at)}</span>
            </div>
          </li>
        );
      })}
      </ul>
      <div className="border-t border-separator px-4 py-2.5 text-right">
        <Link
          to="/dashboard?view=earnings"
          className="text-sm font-semibold text-foreground underline decoration-border underline-offset-4 hover:decoration-foreground"
        >
          View transaction details
        </Link>
      </div>
    </div>
  )
}
