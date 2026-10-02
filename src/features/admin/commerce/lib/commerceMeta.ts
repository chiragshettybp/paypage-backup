import type { StatusTone } from '../../../../components/ui/StatusPill'
import type { AdminFeeSnapshot } from '../../lib/types'

export interface CommerceMeta {
  tone: StatusTone
  label: string
}

export function orderStatusMeta(status: string | null | undefined): CommerceMeta {
  switch (status) {
    case 'paid':
      return { tone: 'green', label: 'Paid' }
    case 'pending':
      return { tone: 'amber', label: 'Pending' }
    case 'failed':
      return { tone: 'red', label: 'Failed' }
    case 'refunded':
      return { tone: 'slate', label: 'Refunded' }
    default:
      return { tone: 'slate', label: status ?? 'Unknown' }
  }
}

export function paymentStatusMeta(status: string | null | undefined): CommerceMeta {
  switch (status) {
    case 'captured':
      return { tone: 'green', label: 'Captured' }
    case 'refunded':
      return { tone: 'slate', label: 'Refunded' }
    case 'authorized':
      return { tone: 'blue', label: 'Authorized' }
    case 'pending':
      return { tone: 'amber', label: 'Pending' }
    case 'created':
      return { tone: 'amber', label: 'Created' }
    case 'failed':
      return { tone: 'red', label: 'Failed' }
    default:
      return { tone: 'slate', label: status ?? 'Unknown' }
  }
}

export function bookingStatusMeta(status: string | null | undefined): CommerceMeta {
  switch (status) {
    case 'confirmed':
      return { tone: 'green', label: 'Confirmed' }
    case 'completed':
      return { tone: 'blue', label: 'Completed' }
    case 'pending':
      return { tone: 'amber', label: 'Pending' }
    case 'cancelled':
      return { tone: 'slate', label: 'Cancelled' }
    case 'failed':
      return { tone: 'red', label: 'Failed' }
    default:
      return { tone: 'slate', label: status ?? 'Unknown' }
  }
}

export function slotFlagMeta(flag: boolean): CommerceMeta {
  return flag ? { tone: 'red', label: 'Slot unavailable' } : { tone: 'slate', label: 'Slot OK' }
}

/** Mask an email for collapsed buyer PII, e.g. a.m@domain → a.m…@domain. */
export function maskEmail(email: string | null | undefined): string {
  if (!email) return '—'
  const at = email.indexOf('@')
  if (at <= 0) return email
  const local = email.slice(0, at)
  const domain = email.slice(at)
  if (local.length <= 3) return local + '…' + domain
  return local.slice(0, 2) + '…' + domain
}

export const FEE_TOLERANCE = 0.01

/**
 * The exact fields `verifyFeeSnapshot` reads. Narrower than the full snapshot
 * on purpose: callers that only have the money columns can verify them, and
 * adding a pricing column to a transaction can never break this check.
 */
export type FeeArithmetic = Pick<
  AdminFeeSnapshot,
  'gross_amount' | 'commission_amount' | 'transaction_fee_amount' | 'creator_net_amount'
>

/**
 * Verify a purchase-time fee snapshot instead of recomputing it: fees were
 * frozen when the order/booking was placed, so we can only assert the pieces
 * add up. Null amounts count as zero (commission may be waived).
 */
export function verifyFeeSnapshot(snapshot: FeeArithmetic): {
  consistent: boolean
  delta: number
} {
  const { gross_amount: gross, commission_amount, transaction_fee_amount, creator_net_amount: net } = snapshot
  const commission = commission_amount ?? 0
  const fee = transaction_fee_amount ?? 0
  const computedNet = gross - commission - fee
  const delta = Math.abs(computedNet - (net ?? 0))
  return { consistent: delta <= FEE_TOLERANCE, delta }
}

/** A name for a buyer/creator record — falls back to email local part. */
export function displayName(name: string | null | undefined, email: string | null | undefined): string {
  if (name) return name
  if (email) {
    const local = email.slice(0, email.indexOf('@'))
    return local || email
  }
  return 'Unknown buyer'
}