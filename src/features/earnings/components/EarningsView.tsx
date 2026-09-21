import { useState } from 'react'
import { AlertTriangle, Clock, Receipt, TrendingUp, Wallet } from 'lucide-react'
import { PageHeader } from '../../../components/ui/PageHeader'
import { EmptyState } from '../../../components/ui/EmptyState'
import { ErrorState } from '../../../components/ui/ErrorState'
import { ListSkeleton, StatCardSkeleton } from '../../../components/ui/LoadingState'
import { Amount } from '../../../components/ui/Amount'
import { Pagination } from '../../finance/components/Pagination'
import { StatCard } from '../../dashboard/components/StatCard'
import { useBalance } from '../../finance/hooks/useBalance'
import { useTransactions } from '../hooks/useTransactions'
import { TransactionItem } from './TransactionItem'
import { PAGE_SIZE } from '../../../lib/api'

export function EarningsView() {
  const [page, setPage] = useState(0)
  const balance = useBalance()
  const transactions = useTransactions(page)

  const rows = transactions.data?.rows ?? []
  const total = transactions.data?.total ?? 0

  return (
    <div className="space-y-6">
      <PageHeader
        title="Earnings"
        description="Everything you’ve earned, net of platform fees — with every fee broken out."
      />

      {balance.isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3" aria-live="polite">
          <StatCardSkeleton />
          <StatCardSkeleton />
          <StatCardSkeleton />
        </div>
      ) : balance.isError || !balance.data ? (
        <ErrorState
          title="We couldn’t load your balance"
          description="Something went wrong while fetching your earnings. Please try again."
          isRetrying={balance.isFetching}
          onRetry={() => balance.refetch()}
        />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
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
            />
          </div>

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
