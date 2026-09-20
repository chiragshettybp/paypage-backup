import { BadgeCheck, Percent, Wallet } from 'lucide-react'
import { Skeleton } from '@heroui/react'
import { usePlatformSettings } from '../../../hooks/usePlatformSettings'
import { computeFees } from '../../../lib/fee'
import { formatInrWhole } from '../../../lib/format'

export function PricingSection() {
  const { data, isLoading, isError } = usePlatformSettings()
  const breakdown = data ? computeFees(1000, data) : null

  return (
    <section className="border-y border-border bg-surface-secondary/60">
      <div className="mx-auto grid max-w-6xl items-center gap-10 px-4 py-16 sm:px-6 lg:grid-cols-2 lg:px-8">
        <div>
          <span className="inline-flex items-center rounded-full border border-border bg-surface px-3 py-1 text-xs font-medium text-muted">
            Pricing
          </span>
          <h2 className="mt-4 text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
            Priced to grow with you
          </h2>
          <p className="mt-3 text-sm text-muted sm:text-base">
            No subscription, no setup fee and no monthly cost. PayPage takes a small commission only
            when you make a sale — so we only win when you win.
          </p>

          <dl className="mt-8 space-y-5">
            <div className="flex items-start gap-3">
              <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent-soft-foreground">
                <BadgeCheck className="size-5" aria-hidden="true" />
              </span>
              <div>
                <dt className="text-sm font-semibold text-foreground">0% upfront</dt>
                <dd className="text-sm text-muted">
                  Create your page and list products for free.
                </dd>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent-soft-foreground">
                <Percent className="size-5" aria-hidden="true" />
              </span>
              <div>
                <dt className="text-sm font-semibold text-foreground">
                  {isLoading ? (
                    <Skeleton className="inline-block h-4 w-40 rounded" />
                  ) : isError || !data ? (
                    'A small commission per sale'
                  ) : (
                    `${data.commission_rate}% commission per sale`
                  )}
                </dt>
                <dd className="text-sm text-muted">
                  {isLoading ? (
                    <Skeleton className="mt-1 inline-block h-4 w-56 rounded" />
                  ) : isError || !data ? (
                    'Charged only when you earn, never before.'
                  ) : (
                    <>Payment gateway fees (about {data.transaction_fee_rate}%) apply separately.</>
                  )}
                </dd>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent-soft-foreground">
                <Wallet className="size-5" aria-hidden="true" />
              </span>
              <div>
                <dt className="text-sm font-semibold text-foreground">Earnings are always net</dt>
                <dd className="text-sm text-muted">
                  Fees are deducted at the time of sale, so your balance only ever shows what you
                  actually earned.
                </dd>
              </div>
            </div>
          </dl>
        </div>

        <div className="rounded-3xl border border-border bg-surface p-6 shadow-sm sm:p-8">
          <h3 className="text-sm font-semibold text-foreground">Example: a ₹1,000 sale</h3>
          <p className="mt-1 text-xs text-muted">Illustrative breakdown using current rates.</p>

          <dl className="mt-6 space-y-3 text-sm">
            <div className="flex items-center justify-between">
              <dt className="text-muted">Buyer pays</dt>
              <dd className="font-semibold text-foreground">₹1,000</dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-muted">
                Payment gateway fee{data ? ` (${data.transaction_fee_rate}%)` : ''}
              </dt>
              <dd className="font-medium text-danger">
                {breakdown ? `− ${formatInrWhole(breakdown.transactionFeeAmount)}` : '—'}
              </dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-muted">
                PayPage commission{data ? ` (${data.commission_rate}%)` : ''}
              </dt>
              <dd className="font-medium text-danger">
                {breakdown ? `− ${formatInrWhole(breakdown.commissionAmount)}` : '—'}
              </dd>
            </div>
            <div className="mt-2 flex items-center justify-between border-t border-separator pt-4">
              <dt className="font-semibold text-foreground">You keep</dt>
              <dd className="text-lg font-bold text-success">
                {breakdown ? formatInrWhole(breakdown.creatorNet) : '—'}
              </dd>
            </div>
          </dl>

          {isError ? (
            <p className="mt-4 text-xs text-muted">
              Live fee rates are temporarily unavailable. Final amounts are always shown at checkout.
            </p>
          ) : null}
        </div>
      </div>
    </section>
  )
}
