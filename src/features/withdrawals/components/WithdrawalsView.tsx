import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Banknote, CheckCircle2, Eye, EyeOff, Wallet } from 'lucide-react'
import { Button } from '@heroui/react'
import { PageHeader } from '../../../components/ui/PageHeader'
import { StatGrid } from '../../../components/ui/StatGrid'
import { EmptyState } from '../../../components/ui/EmptyState'
import { ErrorState } from '../../../components/ui/ErrorState'
import { ListSkeleton, StatCardSkeleton } from '../../../components/ui/LoadingState'
import { Amount } from '../../../components/ui/Amount'
import { StatusPill } from '../../../components/ui/StatusPill'
import { StatCard } from '../../dashboard/components/StatCard'
import { useAuth } from '../../../hooks/useAuth'
import { useBalance } from '../../finance/hooks/useBalance'
import { useClippedSummary } from '../../clips/hooks/useBrowseClipCampaigns'
import { clipEarningsTotals } from '../../clips/lib/clippedSummary'
import { useWithdrawals } from '../hooks/useWithdrawals'
import { withdrawalStatusMeta } from '../../finance/lib/status'
import { formatDateTime, formatInr } from '../../../lib/format'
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
          <p className="mt-1 text-xs text-muted">UTR Number: {withdrawal.reference_id}</p>
        ) : null}
      </div>
      <span className="shrink-0 text-sm font-semibold">
        <Amount value={-Math.abs(withdrawal.amount)} tone="negative" signed />
      </span>
    </li>
  )
}

function maskAccountNumber(accountNumber: string): string {
  const digits = accountNumber.replace(/\D/g, '')
  if (digits.length <= 4) return '••••'
  return `••••••${digits.slice(-4)}`
}

function PayoutDetailsCard({ payoutReady }: { payoutReady: boolean }) {
  const { profile } = useAuth()
  const [visible, setVisible] = useState(false)
  const details = parsePayoutDetails(profile?.payout_details)

  return (
    <div className="card p-5">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent-soft-foreground">
            {payoutReady ? (
              <CheckCircle2 className="size-5" aria-hidden="true" />
            ) : (
              <Banknote className="size-5" aria-hidden="true" />
            )}
          </span>
          <p className="text-sm font-medium leading-5 text-muted">Payout details</p>
        </div>
        {payoutReady ? (
          <Button
            type="button"
            variant="ghost"
            size="md"
            className="min-h-9"
            aria-pressed={visible}
            onPress={() => setVisible((value) => !value)}
          >
            {visible ? (
              <>
                <EyeOff className="size-3.5" aria-hidden="true" />
                Hide
              </>
            ) : (
              <>
                <Eye className="size-3.5" aria-hidden="true" />
                Show
              </>
            )}
          </Button>
        ) : null}
      </div>

      {payoutReady ? (
        <dl className="mt-3 space-y-2 text-sm leading-5">
          <div className="flex items-center justify-between gap-3">
            <dt className="text-muted">Account holder</dt>
            <dd className="truncate font-semibold text-foreground">
              {visible ? details.account_holder_name : '••••••'}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-3">
            <dt className="text-muted">Account number</dt>
            <dd className="font-semibold tabular-nums text-foreground">
              {visible ? details.account_number : maskAccountNumber(details.account_number)}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-3">
            <dt className="text-muted">IFSC code</dt>
            <dd className="font-semibold tabular-nums text-foreground">
              {visible ? details.ifsc_code : '••••••'}
            </dd>
          </div>
        </dl>
      ) : (
        <p className="mt-3 text-sm leading-5">
          <Link
            to="/dashboard?view=settings"
            className="rounded font-medium text-accent-soft-foreground underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          >
            Add your bank details in Settings
          </Link>
        </p>
      )}
    </div>
  )
}

export function WithdrawalsView() {
  const { profile } = useAuth()
  const balance = useBalance()
  const clipped = useClippedSummary()
  const withdrawals = useWithdrawals()

  const payoutReady = hasPayoutDetails(profile?.payout_details)
  const rows = withdrawals.data ?? []

  // Phase 9: the figure this page quotes is spendable (ledger minus locked
  // clipping rewards) and the lock line needs the locked half — both come
  // from creator_clipped_summary, computed server-side; this view formats,
  // it never subtracts. If that helper fails, withdrawals must keep working
  // (docs §15): fall back to the balance summary's available with nothing
  // locked, knowing create_withdrawal_reservation re-checks eligibility
  // authoritatively either way.
  const clipTotals = clipped.data ? clipEarningsTotals(clipped.data) : null
  const availableToWithdraw = clipTotals ? clipTotals.available : (balance.data?.available ?? 0)
  const lockedClips = clipTotals ? clipTotals.locked : 0
  const moneyLoading = balance.isLoading || clipped.isLoading
  const moneyUnreadable = balance.isError || !balance.data

  return (
    <div className="space-y-6">
      <PageHeader
        title="Withdrawals"
        description="Your available balance and the withdrawal requests you've submitted for review."
      />

      {moneyLoading ? (
        <StatGrid className="sm:grid-cols-2" aria-live="polite">
          <StatCardSkeleton />
          <StatCardSkeleton />
        </StatGrid>
      ) : moneyUnreadable ? (
        <ErrorState
          title="We couldn't load your balance"
          description="Something went wrong while fetching your available balance. Please try again."
          isRetrying={balance.isFetching}
          onRetry={() => balance.refetch()}
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          <StatCard
            icon={Wallet}
            label="Available to withdraw"
            value={<Amount value={availableToWithdraw} />}
            hint={
              lockedClips > 0
                ? `Excludes ${formatInr(lockedClips)} locked in clipping campaigns`
                : 'Settled and ready for payout'
            }
          />
          <PayoutDetailsCard payoutReady={payoutReady} />
        </div>
      )}

      {!moneyLoading && !moneyUnreadable && (
        <WithdrawalRequestForm
          availableBalance={availableToWithdraw}
          lockedClips={lockedClips}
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
            isRetrying={withdrawals.isFetching}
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