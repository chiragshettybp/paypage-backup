import { useState } from 'react'
import { Button, toast } from '@heroui/react'
import { ChevronDown, Download, Package } from 'lucide-react'
import { Amount } from '../../../components/ui/Amount'
import { StatusPill } from '../../../components/ui/StatusPill'
import { InlineLoader } from '../../../components/ui/LoadingState'
import { cn } from '../../../lib/utils'
import { formatDateTime } from '../../../lib/format'
import { formatPaidAmount, formatPricingMode, toPricingConfig } from '../../../lib/pricing'
import { orderStatusMeta } from '../../finance/lib/status'
import { SaleBreakdown } from '../../finance/components/SaleBreakdown'
import { useDownloadOrder } from '../hooks/useOrders'
import type { EnrichedOrder } from '../../../lib/types'
import type { OrderRole } from '../../../lib/api'

interface OrderCardProps {
  order: EnrichedOrder
  role: OrderRole
}

export function OrderCard({ order, role }: OrderCardProps) {
  const [expanded, setExpanded] = useState(false)
  const download = useDownloadOrder()
  const status = orderStatusMeta(order.status)
  const detailsId = `order-breakdown-${order.id}`

  const counterparty =
    role === 'seller'
      ? order.buyer_username
        ? `@${order.buyer_username}`
        : order.buyer_name || order.buyer_email
      : order.seller_username
        ? `@${order.seller_username}`
        : 'Creator'

  const hasSnapshot =
    order.status === 'paid' &&
    order.commission_amount != null &&
    order.transaction_fee_amount != null &&
    order.creator_net_amount != null &&
    order.commission_rate != null &&
    order.transaction_fee_rate != null

  const isDownloading = download.isPending && download.variables?.id === order.id

  return (
    <li className="px-4 py-4 transition-colors hover:bg-surface-secondary/50">
      <article className="flex flex-col gap-3" aria-label={`Order for ${order.product_title ?? 'a product'}`}>
        <div className="flex items-start gap-3">
          <span className="inline-flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-surface-secondary text-muted">
            {order.product_thumbnail_url ? (
              <img
                src={order.product_thumbnail_url}
                alt=""
                loading="lazy"
                className="size-full object-cover"
              />
            ) : (
              <Package className="size-5" aria-hidden="true" />
            )}
          </span>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="truncate text-sm font-semibold leading-5 tracking-tight text-foreground">
                {order.product_title ?? 'Product'}
              </h3>
              <StatusPill tone={status.tone} label={status.label} />
            </div>
            <p className="mt-0.5 truncate text-xs leading-4 text-muted">
              {role === 'seller' ? 'Buyer' : 'Seller'}: {counterparty}
            </p>
            <p className="text-xs leading-4 text-muted">{formatDateTime(order.created_at)}</p>
          </div>

          <div className="flex shrink-0 flex-col items-end gap-0.5">
            <span className="text-sm font-semibold text-foreground">
              {formatPaidAmount(order.gross_amount)}
            </span>
            {order.pricing_type === 'customer_decides' ? (
              <span className="text-xs text-muted">{formatPricingMode(toPricingConfig(order))}</span>
            ) : null}
            {role === 'seller' && hasSnapshot ? (
              <span className="text-xs text-success">
                +<Amount value={order.creator_net_amount} />
              </span>
            ) : (
              <span className="text-xs text-muted">{role === 'seller' ? 'Earning' : 'Paid'}</span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {role === 'buyer' && order.status === 'paid' ? (
            <Button
              size="md"
              variant="secondary"
              className="min-h-11"
              isDisabled={isDownloading}
              onPress={() =>
                download.mutate(order, {
                  onError: (error: unknown) => toast.danger((error as Error).message),
                })
              }
            >
              {isDownloading ? (
                <InlineLoader />
              ) : (
                <Download className="size-4" aria-hidden="true" />
              )}
              Download file
            </Button>
          ) : null}

          {role === 'seller' ? (
            <Button
              size="md"
              variant="ghost"
              className="min-h-11"
              aria-expanded={expanded}
              aria-controls={detailsId}
              onPress={() => setExpanded((value) => !value)}
            >
              Fee breakdown
              <ChevronDown
                className={cn('chevron-rotate size-4', expanded && 'rotate-180')}
                aria-hidden="true"
              />
            </Button>
          ) : null}
        </div>

        {role === 'seller' && expanded ? (
          <div id={detailsId} className="fade-up rounded-xl bg-surface-secondary p-3">
            {hasSnapshot ? (
              <SaleBreakdown
                grossAmount={Number(order.gross_amount)}
                commissionRate={Number(order.commission_rate)}
                commissionAmount={Number(order.commission_amount)}
                transactionFeeRate={Number(order.transaction_fee_rate)}
                transactionFeeAmount={Number(order.transaction_fee_amount)}
                creatorNetAmount={Number(order.creator_net_amount)}
              />
            ) : (
              <p className="text-xs text-muted">
                {order.status === 'pending'
                  ? 'Platform fees are calculated the moment this payment completes.'
                  : 'No fee breakdown is available for this order.'}
              </p>
            )}
          </div>
        ) : null}
      </article>
    </li>
  )
}
