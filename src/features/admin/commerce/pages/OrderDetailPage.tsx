import type { ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'
import { safeHref } from '../../../../lib/safeUrl'
import { useQuery } from '@tanstack/react-query'
import { ArrowLeft, BadgeCheck, CheckCircle2, Download, Link2, Receipt, ShieldCheck, TriangleAlert, Users } from 'lucide-react'
import { Button } from '@heroui/react'
import { PageHeader } from '../../../../components/ui/PageHeader'
import { StatGrid } from '../../../../components/ui/StatGrid'
import { PageMetaBar } from '../../../../components/admin/PageMetaBar'
import { StatusPill } from '../../../../components/ui/StatusPill'
import { Amount } from '../../../../components/ui/Amount'
import { ErrorState } from '../../../../components/ui/ErrorState'
import { ListSkeleton, StatCardSkeleton } from '../../../../components/ui/LoadingState'
import { StatCard } from '../../../dashboard/components/StatCard'
import { formatDateTime } from '../../../../lib/format'
import {
  formatPaidAmount,
  formatPricingMode,
  toPricingConfig,
} from '../../../../lib/pricing'
import { fetchOrderDelivery } from '../../../../lib/api'
import { useAdminOrder } from '../hooks/useAdminCommerce'
import { orderStatusMeta, verifyFeeSnapshot } from '../lib/commerceMeta'
import { TraceChain } from '../components/TraceChain'
import type { AdminOrderDetail } from '../../lib/types'

export function OrderDetailPage() {
  const params = useParams<{ id: string }>()
  const orderId = params.id ?? ''

  const detail = useAdminOrder(orderId)
  const order = detail.data?.order ?? null

  const delivery = useQuery({
    queryKey: ['admin-order-delivery', orderId] as const,
    queryFn: () => fetchOrderDelivery(orderId),
    enabled: Boolean(order && order.status === 'paid'),
    retry: false,
  })

  if (detail.isLoading) {
    return (
      <div className="space-y-6">
        <DetailBackLink />
        <StatGrid className="sm:grid-cols-2 lg:grid-cols-4">
          <StatCardSkeleton />
          <StatCardSkeleton />
          <StatCardSkeleton />
          <StatCardSkeleton />
        </StatGrid>
        <ListSkeleton rows={3} />
      </div>
    )
  }

  if (detail.isError || !detail.data || !order) {
    return (
      <div className="space-y-6">
        <DetailBackLink />
        <ErrorState
          title="We couldn’t load this order"
          description="It may no longer exist, or something went wrong while fetching the record. Please go back and try again."
          isRetrying={detail.isFetching}
          onRetry={() => void detail.refetch()}
          action={
            <Button variant="secondary" size="md" className="min-h-11" onPress={() => void detail.refetch()}>
              Reload
            </Button>
          }
        />
      </div>
    )
  }

  return <OrderDetailContent detail={detail.data} delivery={delivery.data} deliveryError={delivery.isError} />
}

function OrderDetailContent({
  detail,
  delivery,
  deliveryError,
}: {
  detail: AdminOrderDetail
  delivery: { download_url?: string | null; file_unavailable?: boolean; item_title?: string | null } | undefined
  deliveryError: boolean
}) {
  const order = detail.order
  const status = orderStatusMeta(order.status)
  const fee = verifyFeeSnapshot(order)
  const platformTake = (order.commission_amount ?? 0) + (order.transaction_fee_amount ?? 0)
  const buyerLabel = order.buyer_name || detail.buyer.email || 'Unknown buyer'

  const feeSource = fee.consistent ? (
    <span className="inline-flex items-center gap-1.5 text-success">
      <CheckCircle2 className="size-3.5" aria-hidden="true" />
      Snapshot verified
    </span>
  ) : (
    <span className="inline-flex items-center gap-1.5 text-danger">
      <TriangleAlert className="size-3.5" aria-hidden="true" />
      Snapshot mismatch · off by {formatInr(Math.abs(fee.delta))}
    </span>
  )

  return (
    <div className="space-y-6">
      <DetailBackLink />

      <PageHeader
        title={detail.item?.title ?? '(deleted item)'}
        description={`Order ${order.id.slice(0, 8)} · purchased by ${buyerLabel}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <StatusPill tone={status.tone} label={status.label} />
            {order.product_id ? (
              <Link
                to={`/admin/products/${order.product_id}`}
                className="inline-flex h-8 items-center gap-1.5 rounded-full border border-border bg-surface px-3 text-xs font-medium leading-4 text-foreground transition-colors hover:bg-surface-secondary"
              >
                <Link2 className="size-3.5 text-muted" aria-hidden="true" />
                View product
              </Link>
            ) : null}
          </div>
        }
      />
<PageMetaBar
        sources={[
          { label: 'Fees frozen at purchase — verified, not recomputed', kind: 'authoritative' },
          { label: order.status === 'paid' ? 'Captured payment moves money into the ledger' : 'No captured payment — no ledger credit', kind: 'authoritative' },
          { label: 'Withdrawal hops = pooled fund reservations', kind: 'derived' },
        ]}
      />

      <section className="rounded-xl border border-border bg-surface p-4 shadow-sm">
        <h2 className="flex items-center gap-2 text-sm font-semibold leading-5 tracking-tight text-foreground">
          <Receipt className="size-4 text-muted" aria-hidden="true" />
          Pricing at purchase
        </h2>
        <dl className="mt-3 grid gap-2.5 sm:grid-cols-2 text-sm leading-5">
          <InfoRow label="Mode" value={formatPricingMode(toPricingConfig(order))} />
          <InfoRow
            label={order.pricing_type === 'fixed' ? 'Fixed price' : 'Minimum price'}
            value={
              order.pricing_type === 'fixed'
                ? order.priced_fixed_amount === 0
                  ? 'Free'
                  : formatInr(order.priced_fixed_amount ?? 0)
                : order.priced_minimum_amount === 0
                  ? 'Free minimum'
                  : formatInr(order.priced_minimum_amount ?? 0)
            }
          />
          {order.pricing_type === 'customer_decides' && order.priced_suggested_amount !== null && (
            <InfoRow label="Suggested price" value={formatInr(order.priced_suggested_amount ?? 0)} />
          )}
          {order.pricing_type === 'customer_decides' && order.customer_selected_amount !== null && (
            <InfoRow label="Customer paid" value={formatInr(order.customer_selected_amount ?? 0)} />
          )}
          <InfoRow label="Total" value={formatPaidAmount(order.gross_amount)} />
        </dl>
      </section>

      <StatGrid className="sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          icon={Receipt}
          label="Gross"
          value={<Amount value={order.gross_amount} />}
          hint="Purchase-time gross"
          source={{ label: 'Fee snapshot', kind: 'authoritative' }}
        />
        <StatCard
          icon={ShieldCheck}
          label="Platform take"
          value={<Amount value={platformTake} />}
          hint={`${order.commission_rate ?? 0}% commission · ${order.transaction_fee_rate ?? 0}% fees`}
          source={{ label: 'Fee snapshot', kind: 'authoritative' }}
        />
        <StatCard
          icon={BadgeCheck}
          label="Net to creator"
          value={<Amount value={order.creator_net_amount ?? 0} />}
          hint={feeSource}
          source={{ label: 'Fee snapshot', kind: 'authoritative' }}
        />
        <StatCard
          icon={Users}
          label="Delivered"
          value={detail.product_access ? 'Yes' : 'No'}
          hint="Product access row"
          source={{ label: detail.product_access ? 'Authoritative' : 'Derived', kind: detail.product_access ? 'authoritative' : 'derived' }}
        />
      </StatGrid>

      <div className="grid gap-4 lg:grid-cols-5">
        <section className="lg:col-span-3 rounded-xl border border-border bg-surface p-5 shadow-sm">
          <h2 className="flex items-center gap-2 text-sm font-semibold leading-5 tracking-tight text-foreground">
            <Receipt className="size-4 text-muted" aria-hidden="true" />
            Money trace
          </h2>
          <div className="mt-4">
            <TraceChain
              source={{
                label: 'Order',
                title: detail.item?.title ?? '(deleted item)',
                detail: `Snapshot fees · v${order.fee_config_version} · ${formatDateTime(order.created_at)}`,
                statusLabel: status.label,
                createdAt: order.created_at,
              }}
              payments={detail.payments}
              ledgerEntries={detail.ledger_entries}
              withdrawals={detail.withdrawals}
              endNode={
                detail.product_access
                  ? {
                      title: 'Delivered',
                      detail: (
                        <>
                          <p className="text-foreground">{detail.product_access.file_path ?? '—'}</p>
                          <p className="text-muted">Accessed by {detail.product_access.buyer_email}</p>
                        </>
                      ),
                    }
                  : null
              }
            />
          </div>
        </section>

        <div className="space-y-4 lg:col-span-2">
          <FeeBreakdown detail={detail} />

          <section className="rounded-xl border border-border bg-surface p-5 shadow-sm">
            <h2 className="flex items-center gap-2 text-sm font-semibold leading-5 tracking-tight text-foreground">
              <Users className="size-4 text-muted" aria-hidden="true" />
              Parties
            </h2>
            <dl className="mt-3 space-y-2.5 text-sm leading-5">
              <InfoRow
                label="Buyer"
                value={
                  <>
                    <p className="text-foreground">{detail.buyer.name || order.buyer_name}</p>
                    <p className="font-normal text-muted">{order.buyer_email}</p>
                  </>
                }
              />
              <InfoRow
                label="Seller"
                value={
                  <Link
                    to={`/admin/creators/${order.seller_creator_id}`}
                    className="text-foreground underline-offset-2 hover:underline"
                  >
                    {detail.seller.name || detail.seller.username || 'Unknown creator'}
                  </Link>
                }
              />
              <InfoRow label="Purchased" value={formatDateTime(order.created_at)} />
              <InfoRow label="Updated" value={formatDateTime(order.updated_at)} />
            </dl>
          </section>

          <section className="rounded-xl border border-border bg-surface p-5 shadow-sm">
            <h2 className="flex items-center gap-2 text-sm font-semibold leading-5 tracking-tight text-foreground">
              <Download className="size-4 text-muted" aria-hidden="true" />
              Delivery
            </h2>
            <div className="mt-3 space-y-2.5 text-sm leading-5">
              {deliveryError ? (
                <p className="text-muted">
                  {order.status === 'paid'
                    ? 'The delivery record couldn’t be resolved for this payment.'
                    : 'No delivery until the payment is captured.'}
                </p>
              ) : delivery?.download_url ? (
                <a
                  href={safeHref(delivery.download_url)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-11 items-center gap-2 rounded-xl border border-border bg-surface px-4 text-sm font-medium text-foreground transition-colors hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                >
                  <Download className="size-4" aria-hidden="true" />
                  Open signed file link
                </a>
              ) : (
                <p className="text-muted">{order.status === 'paid' ? 'No download link — the product file may be unavailable.' : 'Not delivered yet.'}</p>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  )
}

function FeeBreakdown({ detail }: { detail: AdminOrderDetail }) {
  const order = detail.order
  return (
    <section className="rounded-xl border border-border bg-surface p-5 shadow-sm">
      <h2 className="flex items-center gap-2 text-sm font-semibold leading-5 tracking-tight text-foreground">
        <BadgeCheck className="size-4 text-muted" aria-hidden="true" />
        Fee breakdown
      </h2>
      <dl className="mt-3 space-y-2.5 text-sm leading-5">
        <InfoRow label="Gross" value={formatInr(order.gross_amount)} />
        <InfoRow label={`Commission @ ${order.commission_rate ?? 0}%`} value={formatInr(order.commission_amount ?? 0)} />
        <InfoRow label={`Transaction fees @ ${order.transaction_fee_rate ?? 0}%`} value={formatInr(order.transaction_fee_amount ?? 0)} />
        <InfoRow label="Net to creator" value={formatInr(order.creator_net_amount ?? 0)} />
        <InfoRow label="Fee config version" value={String(order.fee_config_version)} />
      </dl>
    </section>
  )
}

function formatInr(value: number): string {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(value)
}

function DetailBackLink() {
  return (
    <Link
      to="/admin?view=orders"
      className="inline-flex items-center gap-2 text-sm leading-5 text-muted transition-colors hover:text-foreground"
    >
      <ArrowLeft className="size-4" aria-hidden="true" />
      Back to orders
    </Link>
  )
}

function InfoRow({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4">
      <dt className="text-muted">{label}</dt>
      <dd className="min-w-0 text-right font-medium text-foreground">{value ?? '—'}</dd>
    </div>
  )
}