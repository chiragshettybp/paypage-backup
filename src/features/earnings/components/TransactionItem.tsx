import { useState } from 'react'
import { Button } from '@heroui/react'
import { Award, ChevronDown, Receipt, RotateCcw, SlidersHorizontal, Wallet } from 'lucide-react'
import { Amount } from '../../../components/ui/Amount'
import { StatusPill } from '../../../components/ui/StatusPill'
import { cn } from '../../../lib/utils'
import { formatDateTime } from '../../../lib/format'
import { ledgerTypeMeta, withdrawalStatusMeta } from '../../finance/lib/status'
import { SaleBreakdown } from '../../finance/components/SaleBreakdown'
import type { TransactionRow } from '../../../lib/types'

const ICONS = {
  sale: Receipt,
  withdrawal: Wallet,
  withdrawal_reversal: RotateCcw,
  adjustment: SlidersHorizontal,
  clip_reward: Award,
} as const

interface TransactionItemProps {
  transaction: TransactionRow
}

export function TransactionItem({ transaction }: TransactionItemProps) {
  const [expanded, setExpanded] = useState(false)
  const meta = ledgerTypeMeta(transaction.type)
  const Icon = ICONS[transaction.type] ?? SlidersHorizontal
  const detailsId = `transaction-breakdown-${transaction.id}`

  const hasBreakdown =
    transaction.type === 'sale' &&
    transaction.gross_amount != null &&
    transaction.commission_amount != null &&
    transaction.transaction_fee_amount != null &&
    transaction.creator_net_amount != null &&
    transaction.commission_rate != null &&
    transaction.transaction_fee_rate != null

  const title = transaction.item_title ?? meta.label
  const withdrawalMeta = transaction.withdrawal_status
    ? withdrawalStatusMeta(transaction.withdrawal_status)
    : null

  return (
    <li className="px-4 py-4 transition-colors hover:bg-surface-secondary/50">
      <div className="flex items-start gap-3">
        <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl bg-surface-secondary text-muted">
          <Icon className="size-5" aria-hidden="true" />
        </span>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="truncate text-sm font-semibold leading-5 tracking-tight text-foreground">{title}</h3>
            <StatusPill tone={meta.tone} label={meta.label} />
            {withdrawalMeta ? <StatusPill tone={withdrawalMeta.tone} label={withdrawalMeta.label} /> : null}
            {transaction.type === 'clip_reward' && transaction.reward_status ? (
              <StatusPill
                tone={transaction.reward_status === 'locked' ? 'amber' : 'green'}
                label={transaction.reward_status === 'locked' ? 'Locked' : 'Unlocked'}
              />
            ) : null}
          </div>
          <p className="mt-0.5 text-xs leading-4 text-muted">{formatDateTime(transaction.created_at)}</p>
          {transaction.type === 'clip_reward' && transaction.reward_views != null ? (
            <p className="mt-1 text-xs leading-4 text-muted">
              Priced on {transaction.reward_views.toLocaleString()} verified views at the campaign rate
            </p>
          ) : null}
          {transaction.failure_reason ? (
            <p className="mt-1 text-xs font-medium leading-4 text-danger">{transaction.failure_reason}</p>
          ) : null}
        </div>

        <div className="flex shrink-0 flex-col items-end gap-1">
          <span className="text-sm font-semibold">
            <Amount value={transaction.amount} tone={transaction.amount < 0 ? 'negative' : 'positive'} signed />
          </span>
          {hasBreakdown ? (
            <Button
              size="md"
              variant="ghost"
              className="min-h-11"
              aria-expanded={expanded}
              aria-controls={detailsId}
              onPress={() => setExpanded((value) => !value)}
            >
              Details
              <ChevronDown
                className={cn('chevron-rotate size-3.5', expanded && 'rotate-180')}
                aria-hidden="true"
              />
            </Button>
          ) : null}
        </div>
      </div>

      {expanded && hasBreakdown ? (
        <div id={detailsId} className="fade-up mt-3 rounded-xl bg-surface-secondary p-3">
          <SaleBreakdown
            grossAmount={Number(transaction.gross_amount)}
            commissionRate={Number(transaction.commission_rate)}
            commissionAmount={Number(transaction.commission_amount)}
            transactionFeeRate={Number(transaction.transaction_fee_rate)}
            transactionFeeAmount={Number(transaction.transaction_fee_amount)}
            creatorNetAmount={Number(transaction.creator_net_amount)}
          />
        </div>
      ) : null}
    </li>
  )
}
