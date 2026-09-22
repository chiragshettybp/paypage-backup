import type { ReactNode } from 'react'
import { Landmark, Link2, Receipt, ShoppingBag, Video } from 'lucide-react'
import { StatusPill } from '../../../../components/ui/StatusPill'
import { Amount } from '../../../../components/ui/Amount'
import { formatDateTime } from '../../../../lib/format'
import type {
  AdminTraceLedgerEntry,
  AdminTracePayment,
  AdminTraceWithdrawal,
} from '../../lib/types'
import { paymentStatusMeta } from '../lib/commerceMeta'

interface TraceChainProps {
  /** The purchase that started the chain (order or booking). */
  source: {
    label: string
    title: string
    detail: ReactNode
    statusLabel: string
    createdAt: string
  }
  payments: AdminTracePayment[]
  ledgerEntries: AdminTraceLedgerEntry[]
  withdrawals: AdminTraceWithdrawal[]
  /** Final hop rendered after the ledger: delivery for orders, meeting for bookings. */
  endNode?: {
    title: string
    detail: ReactNode
  } | null
  className?: string
}

/**
 * Vertical trace from a purchase through its payments, the append-only ledger
 * credit, and on to the seller's pooled withdrawal reservations. Every hop is
 * rendered from immutable rows — nothing live is recomputed here.
 */
export function TraceChain({ source, payments, ledgerEntries, withdrawals, endNode }: TraceChainProps) {
  const hasLedger = ledgerEntries.length > 0
  const hasWithdrawals = withdrawals.length > 0

  return (
    <ol className="space-y-0" aria-label="Money trace for this purchase">
      <Hop node={<SourceNode source={source} />} />
      {payments.length > 0 ? (
        <Hop label="Payment" node={<PaymentNodes payments={payments} />} />
      ) : (
        <Hop node={<MissingNode title="No payment pair" detail="No payment row references this purchase yet." />} />
      )}
      {hasLedger ? (
        <Hop label="Ledger" node={<LedgerNodes entries={ledgerEntries} />} />
      ) : (
        <Hop node={<MissingNode title="No ledger credit" detail="Money only enters the creator balance through a captured payment." />} />
      )}
      {hasWithdrawals ? (
        <Hop label="Withdrawal pool" node={<WithdrawalNodes withdrawals={withdrawals} />} />
      ) : (
        <Hop node={<MissingNode title="No withdrawal reservation" detail="The seller hasn’t reserved this money for a payout yet." />} />
      )}
      {endNode ? (
        <Hop node={<FinalNode title={endNode.title} detail={endNode.detail} />} />
      ) : null}
    </ol>
  )
}

function Hop({ label, node }: { label?: string; node: ReactNode }) {
  return (
    <li className="relative flex gap-3 pb-4 last:pb-0">
      <span className="relative mt-2 flex w-px shrink-0 flex-col items-center" aria-hidden="true">
        <span className="size-2 rounded-full border-2 border-primary bg-surface" />
        <span className="mt-2 w-px flex-1 bg-separator" />
      </span>
      <div className="min-w-0 flex-1 rounded-xl border border-border bg-surface-secondary/40 px-4 py-3">
        {label ? <p className="text-[10px] font-semibold uppercase tracking-wider text-muted">{label}</p> : null}
        {node}
      </div>
    </li>
  )
}

function SourceNode({ source }: { source: TraceChainProps['source'] }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <p className="flex items-center gap-2 text-sm font-semibold leading-5 tracking-tight text-foreground">
          <ShoppingBag className="size-4 shrink-0 text-muted" aria-hidden="true" />
          {source.label}
          <span className="font-normal text-muted">
            · <span>{source.title}</span>
          </span>
        </p>
        <p className="mt-1 text-xs leading-4 text-muted">{source.detail}</p>
      </div>
      <div className="flex items-center gap-2">
        <StatusPill tone="blue" label={source.statusLabel} />
        <span className="text-[10px] leading-3 text-muted">{formatDateTime(source.createdAt)}</span>
      </div>
    </div>
  )
}

function PaymentNodes({ payments }: { payments: AdminTracePayment[] }) {
  return (
    <div className="space-y-3">
      {payments.map((payment) => {
        const meta = paymentStatusMeta(payment.status)
        return (
          <div key={payment.id} className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="flex items-center gap-2 text-sm font-medium leading-5 text-foreground">
                <Receipt className="size-4 shrink-0 text-muted" aria-hidden="true" />
                Razorpay payment
              </p>
              <p className="mt-0.5 text-xs leading-4 text-muted">
                {payment.razorpay_payment_id ?? '—'}
                {payment.razorpay_order_id ? ` · ${payment.razorpay_order_id}` : ''}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Amount value={payment.amount} />
              <StatusPill tone={meta.tone} label={meta.label} />
            </div>
          </div>
        )
      })}
    </div>
  )
}

const LEDGER_ICONS = {
  sale: Receipt,
  withdrawal: Landmark,
  withdrawal_reversal: Landmark,
  adjustment: Link2,
} as const

function LedgerNodes({ entries }: { entries: AdminTraceLedgerEntry[] }) {
  return (
    <div className="space-y-3">
      {entries.map((entry) => {
        const Icon = LEDGER_ICONS[entry.type] ?? Link2
        const title = ledgerTitle(entry.type)
        const credit = entry.amount >= 0
        return (
          <div key={entry.id} className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="flex items-center gap-2 text-sm font-medium leading-5 text-foreground">
                <Icon className="size-4 shrink-0 text-muted" aria-hidden="true" />
                {title}
              </p>
              <p className="mt-0.5 text-xs leading-4 text-muted tabular-nums">
                Balance {formatBalance(entry.balance_before)} → {formatBalance(entry.balance_after)}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs leading-4 text-muted">{formatDateTime(entry.created_at)}</span>
              <span className="text-sm font-semibold tabular-nums">
                {credit ? '+' : ''}
                <Amount value={entry.amount} />
              </span>
            </div>
          </div>
        )
      })}
    </div>
  )
}

function WithdrawalNodes({ withdrawals }: { withdrawals: AdminTraceWithdrawal[] }) {
  return (
    <div className="space-y-3">
      {withdrawals.map((withdrawal) => (
        <div key={withdrawal.id} className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="flex items-center gap-2 text-sm font-medium leading-5 text-foreground">
              <Landmark className="size-4 shrink-0 text-muted" aria-hidden="true" />
              {withdrawal.status === 'completed' ? 'Withdrawn to bank' : 'Withdrawal reserved'}
            </p>
            <p className="mt-0.5 text-xs leading-4 text-muted">
              Pooled funds — this reservation isn’t tied to this purchase directly.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Amount value={withdrawal.amount} />
            <StatusPill tone="slate" label={withdrawal.status} />
          </div>
        </div>
      ))}
    </div>
  )
}

function FinalNode({ title, detail }: { title: string; detail: ReactNode }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <p className="flex items-center gap-2 text-sm font-medium leading-5 text-foreground">
          <Video className="size-4 shrink-0 text-muted" aria-hidden="true" />
          {title}
        </p>
      </div>
      <div className="min-w-0 text-right text-xs leading-4 text-muted">{detail}</div>
    </div>
  )
}

function MissingNode({ title, detail }: { title: string; detail: string }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <p className="text-sm font-medium leading-5 text-foreground">{title}</p>
      <p className="text-right text-xs leading-4 text-muted">{detail}</p>
    </div>
  )
}

function ledgerTitle(type: string): string {
  switch (type) {
    case 'sale':
      return 'Sale credited to creator balance'
    case 'withdrawal':
      return 'Withdrawal debited'
    case 'withdrawal_reversal':
      return 'Withdrawal reversed'
    case 'adjustment':
      return 'Adjustment applied'
    default:
      return type
  }
}

function formatBalance(value: number): string {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(value)
}