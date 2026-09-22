import type { AdminPaymentDetail, AdminPaymentReference } from '../../lib/types'
import type { StatusTone } from '../../../../components/ui/StatusPill'
import type { CommerceMeta } from './commerceMeta'
import { paymentStatusMeta } from './commerceMeta'

export function paymentReferenceTypeMeta(type: string | null | undefined): CommerceMeta {
  switch (type) {
    case 'order':
      return { tone: 'blue', label: 'Order' }
    case 'booking':
      return { tone: 'slate', label: 'Booking' }
    default:
      return { tone: 'slate', label: type ?? '—' }
  }
}

export function paymentFlagMeta(flag: { refund: boolean; slot: boolean; aged: boolean }): CommerceMeta | null {
  if (flag.slot) return { tone: 'red', label: 'Slot unavailable' }
  if (flag.refund) return { tone: 'red', label: 'Refund pending' }
  if (flag.aged) return { tone: 'amber', label: 'Aged' }
  return null
}

export { paymentStatusMeta }

export interface RefundPreview {
  /** Confirmation of the flag/write legality: only a captured payment is refundable. */
  refundable: boolean
  /** The amount Razorpay returns to the buyer (the full gross). */
  buyerRefund: number
  /** The creator ledger reversal (the stored NET sale credit, negative). */
  ledgerReversal: number
  /** Whether the exact net was credited server-side (no credit means nothing reverses). */
  credited: boolean
  /** The human text describing the reversed ledger entry. */
  reversalLabel: string
  /** The reference target/status change that refund_payment performs. */
  targetStatus: string
}

/**
 * Refund consequence preview computed from STORED snapshot + ledger rows only
 * (never recomputed from live rates): the buyer refund is the full gross; the
 * ledger reversal is the stored NET credit (or 0 when no sale row exists).
 */
export function refundPreview(
  payment: AdminPaymentDetail['payment'],
  reference: AdminPaymentReference | null,
  flags: AdminPaymentDetail['flags'],
): RefundPreview {
  const refundable = payment.status === 'captured'
  const buyerRefund = reference?.gross_amount ?? payment.amount
  const net = flags.sale_net_amount ?? 0
  const ledgerReversal = refundable && flags.sale_credited && net !== 0 ? -Math.abs(net) : 0
  const credited = flags.sale_credited
  const targetStatus = payment.reference_type === 'order' ? 'refunded' : 'cancelled'
  const reversalLabel = credited
    ? `Reverses the ₹${Math.abs(ledgerReversal).toFixed(2)} net credit with one “adjustment” ledger entry`
    : 'No sale credit was recorded for this payment, so no ledger entry reverses'
  return {
    refundable,
    buyerRefund,
    ledgerReversal,
    credited,
    reversalLabel,
    targetStatus,
  }
}

/** Detail-page flags that the money screen should surface as banners/rows. */
export function paymentSurfaceMeta(detail: AdminPaymentDetail) {
  return paymentFlagMeta({
    refund: Boolean(detail.flags.refund_flag),
    slot: Boolean(detail.flags.slot_unavailable),
    aged: Boolean(detail.flags.aged),
  })
}

/** Legal transitions for the operations panel — mirrors the engine's state machine. */
export function paymentActions(
  status: string,
): { capture: boolean; fail: boolean; refund: boolean } {
  return {
    capture: status === 'authorized',
    fail: status === 'created' || status === 'pending' || status === 'authorized',
    refund: status === 'captured',
  }
}

export type PaymentStatusTone = StatusTone