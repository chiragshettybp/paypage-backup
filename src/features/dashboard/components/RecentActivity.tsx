import { Activity, CalendarCheck, Receipt, Wallet } from 'lucide-react'
import { Amount } from '../../../components/ui/Amount'
import { EmptyState } from '../../../components/ui/EmptyState'
import { timeAgo } from '../../../lib/format'
import type { Booking, LedgerEntry, Order } from '../../../lib/types'

interface ActivityItem {
  id: string
  title: string
  subtitle?: string
  amount: number
  created_at: string
  icon: typeof Activity
}

interface RecentActivityProps {
  orders: Order[]
  bookings: Booking[]
  ledger: LedgerEntry[]
}

const LEDGER_LABELS: Record<LedgerEntry['type'], string> = {
  sale: 'Sale',
  withdrawal: 'Withdrawal',
  withdrawal_reversal: 'Withdrawal reversal',
  adjustment: 'Adjustment',
}

function buildItems({ orders, bookings, ledger }: RecentActivityProps): ActivityItem[] {
  const items: ActivityItem[] = [
    ...orders.map((order) => ({
      id: `order-${order.id}`,
      title: 'Product order',
      subtitle: order.buyer_name,
      amount: Number(order.gross_amount ?? 0),
      created_at: order.created_at,
      icon: Receipt,
    })),
    ...bookings.map((booking) => ({
      id: `booking-${booking.id}`,
      title: 'Session booking',
      subtitle: booking.buyer_name,
      amount: Number(booking.gross_amount ?? 0),
      created_at: booking.created_at,
      icon: CalendarCheck,
    })),
    ...ledger.map((entry) => ({
      id: `ledger-${entry.id}`,
      title: LEDGER_LABELS[entry.type] ?? 'Transaction',
      amount: Number(entry.amount ?? 0),
      created_at: entry.created_at,
      icon: Wallet,
    })),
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
    <ul className="divide-y divide-separator overflow-hidden rounded-xl border border-border bg-surface shadow-sm">
      {items.map((item) => {
        const Icon = item.icon
        return (
          <li key={item.id} className="flex items-center gap-3 px-4 py-3">
            <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-surface-secondary text-muted">
              <Icon className="size-4" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-foreground">{item.title}</p>
              {item.subtitle ? <p className="truncate text-xs text-muted">{item.subtitle}</p> : null}
            </div>
            <div className="flex shrink-0 flex-col items-end gap-0.5">
              <Amount value={item.amount} tone={item.amount < 0 ? 'negative' : 'default'} className="text-sm" />
              <span className="text-xs text-muted">{timeAgo(item.created_at)}</span>
            </div>
          </li>
        )
      })}
    </ul>
  )
}
