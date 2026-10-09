import { useState } from 'react'
import { AlertTriangle, Clock, Lock, Receipt, TrendingUp, Video, Wallet } from 'lucide-react'
import { PageHeader } from '../../../components/ui/PageHeader'
import { StatGrid } from '../../../components/ui/StatGrid'
import { EmptyState } from '../../../components/ui/EmptyState'
import { ErrorState } from '../../../components/ui/ErrorState'
import { ListSkeleton, StatCardSkeleton } from '../../../components/ui/LoadingState'
import { Amount } from '../../../components/ui/Amount'
import { Pagination } from '../../finance/components/Pagination'
import { StatCard } from '../../dashboard/components/StatCard'
import { useBalance } from '../../finance/hooks/useBalance'
import { useClippedSummary } from '../../clips/hooks/useBrowseClipCampaigns'
import { clipEarningsTotals, clipHasClippingHistory } from '../../clips/lib/clippedSummary'
import { earningsLockedHint } from '../../withdrawals/lib/lockedMoneyCopy'
import { useTransactions } from '../hooks/useTransactions'
import { TransactionItem } from './TransactionItem'
import { PAGE_SIZE } from '../../../lib/api'

export function EarningsView() {
  const [page, setPage] = useState(0)
  const balance = useBalance()
  const clipped = useClippedSummary()
  const transactions = useTransactions(page)

  const rows = transactions.data?.rows ?? []
  const total = transactions.data?.total ?? 0

  // Phase 9 Clips block: earned / locked / available, every figure from
  // creator_clipped_summary. Hidden entirely while loading, on helper
  // failure (degrades to the page's existing behaviour, docs §9/§15) and for
  // a creator with no clipping history — an earnings page that is not about
  // clips must not open with a row of zeros.
  const clipTotals = clipped.data ? clipEarningsTotals(clipped.data) : null
  const showClipsBlock =
    !clipped.isLoading &&
    !clipped.isError &&
    clipTotals !== null &&
    clipHasClippingHistory(clipped.data)

  return (
    <div className="space-y-6">
      <PageHeader
        title="Earnings"
        description="Everything you’ve earned, net of platform fees — with every fee broken out."
      />

      {balance.isLoading ? (
        <StatGrid className="sm:grid-cols-2 xl:grid-cols-3" aria-live="polite">
          <StatCardSkeleton />
          <StatCardSkeleton />
          <StatCardSkeleton />
        </StatGrid>
      ) : balance.isError || !balance.data ? (
        <ErrorState
          title="We couldn’t load your balance"
          description="Something went wrong while fetching your earnings. Please try again."
          isRetrying={balance.isFetching}
          onRetry={() => balance.refetch()}
        />
      ) : (
        <>
          <StatGrid className="sm:grid-cols-2 xl:grid-cols-3">
            <StatCard
              icon={Wallet}
              label="Available balance"
              value={<Amount value={balance.data.available} />}
              hint="Settled and ready to withdraw"
            />
            <StatCard
              icon={Clock}
              label="Pending"
              value={<Amount value={balance.data.pending} />}
              hint="Estimated from payments still in progress"
            />
            <StatCard
              icon={TrendingUp}
              label="Total earned"
              value={<Amount value={balance.data.total_earned} />}
              hint="Net of all platform fees"
              className="min-w-0"
            />
            <div className="relative flex items-center justify-center flex-shrink-0 w-full sm:w-32 flex-shrink-0">
              <div className="h-full w-full flex items-center justify-center">
                <img
                  src="/earning-man.png"
                  alt="Earnings illustration"
                  className="h-3/4 w-3/4 object-contain object-center"
                  style={{ objectFit: 'contain' }}
                />
              </div>
            </div>
          </StatGrid>

          {!balance.data.invariant_ok ? (
            <div
              role="alert"
              className="flex items-start gap-3 rounded-xl border border-warning/30 bg-warning-soft p-4 shadow-sm"
            >
              <AlertTriangle className="mt-0.5 size-5 shrink-0 text-warning" aria-hidden="true" />
              <div>
                <p className="text-sm font-semibold leading-5 text-foreground">We’re reconciling your balance</p>
                <p className="mt-0.5 text-sm leading-5 text-muted">
                  A transaction is being checked by our team. Your available balance may update shortly.
                </p>
              </div>
            </div>
          ) : null}
        </>
      )}

      {showClipsBlock && clipTotals ? (
        <section aria-label="Clipping earnings" className="space-y-4">
          <h2 className="text-lg font-semibold leading-7 tracking-tight text-foreground">Clips</h2>
          <StatGrid className="sm:grid-cols-2 xl:grid-cols-3">
            <StatCard
              icon={Video}
              label="Clips earned"
              value={<Amount value={clipTotals.earned} />}
              hint="Approved clip rewards to date"
            />
            {clipTotals.locked > 0 ? (
              <StatCard
                icon={Lock}
                label="Locked"
                value={<Amount value={clipTotals.locked} tone="muted" />}
                hint={earningsLockedHint()}
              />
            ) : null}
            <StatCard
              icon={Wallet}
              label="Available to withdraw"
              value={<Amount value={clipTotals.available} />}
              hint="Ledger balance minus locked clipping rewards"
            />
          </StatGrid>
        </section>
      ) : null}

      <section className="space-y-4">
        <h2 className="text-lg font-semibold leading-7 tracking-tight text-foreground">Transactions</h2>

        {transactions.isLoading ? (
          <ListSkeleton rows={5} />
        ) : transactions.isError ? (
          <ErrorState
            title="We couldn’t load your transactions"
            description="Something went wrong while fetching your ledger. Please try again."
            isRetrying={transactions.isFetching}
            onRetry={() => transactions.refetch()}
          />
        ) : rows.length === 0 ? (
          <EmptyState
            icon={Receipt}
            title="No transactions yet"
            description="Every sale, withdrawal and adjustment will be listed here as it happens."
          />
        ) : (
          <div className="space-y-4">
            <ul className="divide-y divide-separator overflow-hidden rounded-xl border border-border bg-surface shadow-sm">
              {rows.map((transaction) => (
                <TransactionItem key={transaction.id} transaction={transaction} />
              ))}
            </ul>
            <Pagination
              page={page}
              pageSize={PAGE_SIZE}
              total={total}
              itemLabel="transactions"
              onPageChange={setPage}
            />
          </div>
        )}
      </section>
    </div>
  )
}
