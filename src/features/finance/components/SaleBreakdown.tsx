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
        <dt className="text-xs text-muted">Item price</dt>
        <dd className="text-xs text-foreground">
          <Amount value={grossAmount} />
        </dd>
      </div>
      <div className="flex items-center justify-between gap-4 py-1">
        <dt className="text-xs text-muted">Platform commission ({commissionRate}%)</dt>
        <dd className="text-xs text-danger">
          −<Amount value={commissionAmount} />
        </dd>
      </div>
      <div className="flex items-center justify-between gap-4 py-1">
        <dt className="text-xs text-muted">Payment processing ({transactionFeeRate}%)</dt>
        <dd className="text-xs text-danger">
          −<Amount value={transactionFeeAmount} />
        </dd>
      </div>
      <div className="mt-1 flex items-center justify-between gap-4 border-t border-border pt-2">
        <dt className="text-xs font-semibold text-foreground">You receive</dt>
        <dd className="text-sm font-semibold text-success">
          <Amount value={creatorNetAmount} tone="positive" />
        </dd>
      </div>
    </dl>
  )
}
