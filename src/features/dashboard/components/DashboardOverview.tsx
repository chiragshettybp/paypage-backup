import { CalendarCheck, Package, TrendingUp, Wallet } from 'lucide-react'
import { PageHeader } from '../../../components/ui/PageHeader'
import { StatGrid } from '../../../components/ui/StatGrid'
import { ErrorState } from '../../../components/ui/ErrorState'
import { ListSkeleton, StatCardSkeleton } from '../../../components/ui/LoadingState'
import { Amount } from '../../../components/ui/Amount'
import { useAuth } from '../../../hooks/useAuth'
import { useOverview } from '../hooks/useOverview'
import { useBalance } from '../../finance/hooks/useBalance'
import { StatCard } from './StatCard'
import { QuickActions } from './QuickActions'
import { RecentActivity } from './RecentActivity'

function greeting(): string {
  const hour = new Date().getHours()
  if (hour < 12) return 'Good morning'
  if (hour < 18) return 'Good afternoon'
  return 'Good evening'
}

export function DashboardOverview() {
  const { profile } = useAuth()
  const { data, isLoading, isFetching, isError, refetch } = useOverview()
  const balance = useBalance()

  const firstName = (profile?.name ?? '').trim().split(' ')[0]
  const isPending = isLoading || balance.isLoading
  const isFailed = isError || balance.isError || !data || !balance.data

  return (
    <div className="space-y-6">
      <PageHeader
        title={`${greeting()}${firstName ? `, ${firstName}` : ''}`}
        description="Here’s how your PayPage is doing."
        actions={<QuickActions />}
      />

      {isPending ? (
        <div className="space-y-6" aria-live="polite">
          <StatGrid className="sm:grid-cols-2 xl:grid-cols-4">
            <StatCardSkeleton />
            <StatCardSkeleton />
            <StatCardSkeleton />
            <StatCardSkeleton />
          </StatGrid>
          <div className="space-y-4">
            <h2 className="text-lg font-semibold leading-7 tracking-tight text-foreground">Recent activity</h2>
            <ListSkeleton rows={3} />
          </div>
        </div>
      ) : isFailed ? (
        <ErrorState
          title="We couldn’t load your overview"
          description="Something went wrong while fetching your stats. Please try again."
          isRetrying={isFetching || balance.isFetching}
          onRetry={() => {
            void refetch()
            void balance.refetch()
          }}
        />
      ) : (
        <>
          <StatGrid className="sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              icon={Wallet}
              label="Available balance"
              value={<Amount value={balance.data.available} />}
              hint={
                balance.data.pending > 0 ? (
                  <>
                    <Amount value={balance.data.pending} /> pending
                  </>
                ) : (
                  'Ready to withdraw'
                )
              }
            />
            <StatCard
              icon={TrendingUp}
              label="Total earnings"
              value={<Amount value={balance.data.total_earned} />}
              hint="Net of platform fees"
            />
            <StatCard icon={Package} label="Product sales" value={data.productSales} hint="Paid orders" />
            <StatCard
              icon={CalendarCheck}
              label="Session bookings"
              value={data.sessionBookings}
              hint="Confirmed and completed"
            />
          </StatGrid>

          <section className="space-y-4">
            <h2 className="text-lg font-semibold leading-7 tracking-tight text-foreground">Recent activity</h2>
            <RecentActivity
              orders={data.recentOrders}
              bookings={data.recentBookings}
              ledger={data.recentLedger}
            />
          </section>
        </>
      )}
    </div>
  )
}
