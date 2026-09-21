import { BadgeCheck, Percent, Wallet } from 'lucide-react'
import { Skeleton } from '@heroui/react'
import { usePlatformSettings } from '../../../hooks/usePlatformSettings'
import { computeFees } from '../../../lib/fee'
import { formatInrWhole } from '../../../lib/format'
import { Card } from '../../../components/ui/Card'
import { Eyebrow } from '../../../components/ui/Eyebrow'

export function PricingSection() {
  const { data, isLoading, isError } = usePlatformSettings()
  const breakdown = data ? computeFees(1000, data) : null

  return (
    <section className="border-y border-separator bg-surface-secondary">
      <div className="container-marketing grid items-center gap-10 py-16 sm:py-20 lg:grid-cols-2">
        <div>
          <Eyebrow>Pricing</Eyebrow>
          <h2 className="mt-4 text-balance text-2xl font-bold leading-8 tracking-tight text-foreground sm:text-3xl sm:leading-9">
            Priced to grow with you
          </h2>
          <p className="mt-3 text-sm leading-5 text-muted sm:text-base sm:leading-6">
            No subscription, no setup fee and no monthly cost. PayPage takes a small commission only
            when you make a sale — so we only win when you win.
          </p>

          <dl className="mt-8 space-y-6">
            <div className="flex items-start gap-3">
              <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent-soft-foreground">
                <BadgeCheck className="size-5" aria-hidden="true" />
              </span>
              <div>
                <dt className="text-sm font-semibold leading-5 text-foreground">0% upfront</dt>
                <dd className="mt-0.5 text-sm leading-5 text-muted">
                  Create your page and list products for free.
                </dd>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent-soft-foreground">
                <Percent className="size-5" aria-hidden="true" />
              </span>
              <div>
                <dt className="text-sm font-semibold leading-5 text-foreground">
                  {isLoading ? (
                    <Skeleton className="skeleton-wash inline-block h-4 w-40 rounded" />
                  ) : isError || !data ? (
                    'A small commission per sale'
                  ) : (
                    `${data.commission_rate}% commission per sale`
                  )}
                </dt>
                <dd className="mt-0.5 text-sm leading-5 text-muted">
                  {isLoading ? (
                    <Skeleton className="skeleton-wash mt-1 inline-block h-4 w-56 rounded" />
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
                <dt className="text-sm font-semibold leading-5 text-foreground">Earnings are always net</dt>
                <dd className="mt-0.5 text-sm leading-5 text-muted">
                  Fees are deducted at the time of sale, so your balance only ever shows what you
                  actually earned.
                </dd>
              </div>
            </div>
          </dl>
        </div>

        <Card padding="lg">
          <h3 className="text-sm font-semibold leading-5 tracking-tight text-foreground">Example: a ₹1,000 sale</h3>
          <p className="mt-1 text-xs leading-4 text-muted">Illustrative breakdown using current rates.</p>

          <dl className="mt-6 space-y-3 text-sm leading-5">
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
            <p className="mt-4 text-xs leading-4 text-muted">
              Live fee rates are temporarily unavailable. Final amounts are always shown at checkout.
            </p>
          ) : null}
        </Card>
      </div>
    </section>
  )
}
