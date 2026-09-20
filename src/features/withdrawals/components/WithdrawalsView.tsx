import { Link } from 'react-router-dom'
import { Banknote, CheckCircle2, Wallet } from 'lucide-react'
import { PageHeader } from '../../../components/ui/PageHeader'
import { EmptyState } from '../../../components/ui/EmptyState'
import { ErrorState } from '../../../components/ui/ErrorState'
import { ListSkeleton } from '../../../components/ui/LoadingState'
import { Amount } from '../../../components/ui/Amount'
import { StatusPill } from '../../../components/ui/StatusPill'
import { StatCard } from '../../dashboard/components/StatCard'
import { useAuth } from '../../../hooks/useAuth'
import { useBalance } from '../../finance/hooks/useBalance'
import { useWithdrawals } from '../hooks/useWithdrawals'
import { withdrawalStatusMeta } from '../../finance/lib/status'
import { formatDateTime } from '../../../lib/format'
import { parsePayoutDetails, hasPayoutDetails } from '../../profile/lib/payoutDetails'
import { WithdrawalRequestForm } from './WithdrawalRequestForm'
import type { Withdrawal } from '../../../lib/types'

function WithdrawalRow({ withdrawal }: { withdrawal: Withdrawal }) {
  const meta = withdrawalStatusMeta(withdrawal.status)
  return (
    <li className="flex items-start gap-3 px-4 py-4">
      <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl bg-surface-secondary text-muted">
        <Banknote className="size-4" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-sm font-semibold text-foreground">Withdrawal</h3>
          <StatusPill tone={meta.tone} label={meta.label} />
        </div>
        <p className="text-xs text-muted">{formatDateTime(withdrawal.created_at)}</p>
        {withdrawal.status === 'rejected' && withdrawal.failure_reason ? (
          <p className="mt-1 text-xs text-danger">{withdrawal.failure_reason}</p>
        ) : null}
        {withdrawal.status === 'completed' && withdrawal.reference_id ? (
          <p className="mt-1 text-xs text-muted">Ref: {withdrawal.reference_id}</p>
        ) : null}
      </div>
      <span className="shrink-0 text-sm font-semibold">
        <Amount value={withdrawal.amount} tone="negative" signed />
      </span>
    </li>
  )
}

export function WithdrawalsView() {
  const { profile } = useAuth()
  const balance = useBalance()
  const withdrawals = useWithdrawals()

  const payoutDetails = parsePayoutDetails(profile?.payout_details)
  const payoutReady = hasPayoutDetails(profile?.payout_details)
  const rows = withdrawals.data ?? []

  return (
    <div className="space-y-6">
      <PageHeader
        title="Withdrawals"
        description="Your available balance and the withdrawal requests you've submitted for review."
      />

      {balance.isLoading ? (
        <ListSkeleton rows={2} />
      ) : balance.isError || !balance.data ? (
        <ErrorState
          title="We couldn't load your balance"
          description="Something went wrong while fetching your available balance. Please try again."
          onRetry={() => balance.refetch()}
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          <StatCard
            icon={Wallet}
            label="Available to withdraw"
            value={<Amount value={balance.data.available} />}
            hint="Settled and ready for payout"
          />
          <StatCard
            icon={payoutReady ? CheckCircle2 : Banknote}
            label="Payout details"
            value={payoutReady ? 'Ready' : 'Not set'}
            hint={
              payoutReady ? (
                `${payoutDetails.account_holder_name} · ${payoutDetails.ifsc_code}`
              ) : (
                <Link
                  to="/dashboard?view=settings"
                  className="rounded font-medium text-accent-soft-foreground underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                >
                  Add your bank details in Settings
                </Link>
              )
            }
          />
        </div>
      )}

      {!balance.isLoading && balance.data && (
        <WithdrawalRequestForm
          availableBalance={balance.data.available}
          payoutReady={payoutReady}
        />
      )}

      <section className="space-y-4">
        <h2 className="text-lg font-semibold leading-7 tracking-tight text-foreground">Withdrawal history</h2>

        {withdrawals.isLoading ? (
          <ListSkeleton rows={3} />
        ) : withdrawals.isError ? (
          <ErrorState
            title="We couldn't load your withdrawals"
            description="Something went wrong while fetching your withdrawal history. Please try again."
            onRetry={() => withdrawals.refetch()}
          />
        ) : rows.length === 0 ? (
          <EmptyState
            icon={Banknote}
            title="No withdrawals yet"
            description="Your withdrawal requests will appear here once you make them."
          />
        ) : (
          <ul className="divide-y divide-separator overflow-hidden rounded-xl border border-border bg-surface shadow-sm">
            {rows.map((withdrawal) => (
              <WithdrawalRow key={withdrawal.id} withdrawal={withdrawal} />
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}