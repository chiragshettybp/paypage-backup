import {
  ArrowDownToLine,
  BarChart3,
  CalendarCheck,
  CalendarClock,
  HandCoins,
  Landmark,
  Package,
  Receipt,
  Scale,
  Users,
  Wallet,
} from 'lucide-react'
import { StatCard, type StatCardSource } from '../../../../features/dashboard/components/StatCard'
import { StatGrid } from '../../../../components/ui/StatGrid'
import { EmptyState } from '../../../../components/ui/EmptyState'
import { formatInr, formatInrWhole } from '../../../../lib/format'
import { isPlatformStatsEmpty } from '../lib/alerts'
import type { AdminPlatformStats } from '../../lib/types'

const SOURCE: StatCardSource = { label: 'Authoritative', kind: 'authoritative' }

export function StatsGrid({ stats }: { stats: AdminPlatformStats }) {
  return (
    <div className="space-y-4">
      {isPlatformStatsEmpty(stats) ? (
        <EmptyState
          icon={BarChart3}
          title="No activity in this period"
          description="This period has no creator, order, booking or payout activity yet. Try a wider range."
        />
      ) : null}
      <StatGrid className="sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        <StatCard
          icon={Wallet}
          label="Gross volume"
          value={formatInrWhole(stats.gross_volume)}
          hint="Paid orders + confirmed bookings"
          source={SOURCE}
        />
        <StatCard
          icon={HandCoins}
          label="Platform take"
          value={formatInrWhole(stats.platform_take)}
          hint="Commission and fees captured"
          source={SOURCE}
        />
        <StatCard
          icon={Landmark}
          label="Balances total"
          value={formatInrWhole(stats.balances_total)}
          hint="Sum of creator balances"
          source={SOURCE}
        />
        <StatCard
          icon={ArrowDownToLine}
          label="Pending withdrawals"
          value={stats.pending_withdrawals.count}
          hint={`${formatInr(stats.pending_withdrawals.amount)} awaiting review`}
          source={SOURCE}
        />
        <StatCard
          icon={Users}
          label="Creators"
          value={stats.creators.total}
          hint={`${stats.creators.active} active · ${stats.creators.suspended} suspended`}
          source={SOURCE}
        />
        <StatCard
          icon={Package}
          label="Products published"
          value={stats.products.published}
          hint={`${stats.products.draft} draft · ${stats.products.archived} archived`}
          source={SOURCE}
        />
        <StatCard
          icon={CalendarClock}
          label="Sessions active"
          value={stats.sessions.active}
          hint={`${stats.sessions.inactive} inactive · ${stats.sessions.archived} archived`}
          source={SOURCE}
        />
        <StatCard
          icon={Receipt}
          label="Orders paid"
          value={stats.orders.paid_count}
          hint={`${formatInrWhole(stats.orders.gross_amount)} gross`}
          source={SOURCE}
        />
        <StatCard
          icon={CalendarCheck}
          label="Bookings confirmed"
          value={stats.bookings.confirmed_count}
          hint={`${formatInrWhole(stats.bookings.gross_amount)} gross`}
          source={SOURCE}
        />
        <StatCard
          icon={Scale}
          label="Reconciliation findings"
          value={stats.open_reconciliation_findings}
          hint="Open drift against Razorpay"
          source={SOURCE}
        />
      </StatGrid>
    </div>
  )
}