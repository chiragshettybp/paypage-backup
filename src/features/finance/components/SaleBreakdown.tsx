import { Amount } from '../../../components/ui/Amount'

interface SaleBreakdownProps {
  grossAmount: number
  commissionRate: number
  commissionAmount: number
  transactionFeeRate: number
  transactionFeeAmount: number
  creatorNetAmount: number
  className?: string
}

/**
 * The immutable per-sale snapshot: what the buyer paid, what the platform and
 * payment processing took, and the exact NET amount credited to the ledger.
 * Every figure comes from the values frozen onto the row at capture time.
 */
export function SaleBreakdown({
  grossAmount,
  commissionRate,
  commissionAmount,
  transactionFeeRate,
  transactionFeeAmount,
  creatorNetAmount,
  className,
}: SaleBreakdownProps) {
  return (
    <dl className={className}>
      <div className="flex items-center justify-between gap-4 py-1">
        <dt className="text-xs leading-4 text-muted">Buyer paid</dt>
        <dd className="text-xs leading-4 text-foreground tabular-nums">
          <Amount value={grossAmount} />
        </dd>
      </div>
      <div className="flex items-center justify-between gap-4 py-1">
        <dt className="text-xs leading-4 text-muted">Platform fee ({commissionRate}%)</dt>
        <dd className="text-xs leading-4 text-danger tabular-nums">
          −<Amount value={commissionAmount} />
        </dd>
      </div>
      <div className="flex items-center justify-between gap-4 py-1">
        <dt className="text-xs leading-4 text-muted">Payment processing fee ({transactionFeeRate}%)</dt>
        <dd className="text-xs leading-4 text-danger tabular-nums">
          −<Amount value={transactionFeeAmount} />
        </dd>
      </div>
      <div className="mt-1 flex items-center justify-between gap-4 border-t border-border pt-2">
        <dt className="text-xs font-semibold leading-4 text-foreground">You receive (net)</dt>
        <dd className="text-sm font-semibold leading-5 text-success tabular-nums">
          <Amount value={creatorNetAmount} tone="positive" />
        </dd>
      </div>
    </dl>
  )
}

