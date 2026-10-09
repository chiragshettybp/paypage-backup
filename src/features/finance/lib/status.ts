import type { StatusTone } from '../../../components/ui/StatusPill'
import type { BookingStatus, LedgerType, OrderStatus, WithdrawalStatus } from '../../../lib/types'

export interface StatusMeta {
  tone: StatusTone
  label: string
}

export function orderStatusMeta(status: OrderStatus): StatusMeta {
  switch (status) {
    case 'paid':
      return { tone: 'green', label: 'Paid' }
    case 'pending':
      return { tone: 'amber', label: 'Awaiting payment' }
    case 'refunded':
      return { tone: 'slate', label: 'Refunded' }
    case 'failed':
      return { tone: 'red', label: 'Failed' }
    default:
      return { tone: 'slate', label: status }
  }
}

export function bookingStatusMeta(status: BookingStatus): StatusMeta {
  switch (status) {
    case 'confirmed':
      return { tone: 'blue', label: 'Confirmed' }
    case 'completed':
      return { tone: 'green', label: 'Completed' }
    case 'pending':
      return { tone: 'amber', label: 'Awaiting payment' }
    case 'cancelled':
      return { tone: 'slate', label: 'Cancelled' }
    case 'failed':
      return { tone: 'red', label: 'Failed' }
    default:
      return { tone: 'slate', label: status }
  }
}

export function withdrawalStatusMeta(status: WithdrawalStatus): StatusMeta {
  switch (status) {
    case 'pending':
      return { tone: 'amber', label: 'Pending review' }
    case 'approved':
      return { tone: 'blue', label: 'Approved' }
    case 'rejected':
      return { tone: 'red', label: 'Rejected' }
    case 'completed':
      return { tone: 'green', label: 'Completed' }
    default:
      return { tone: 'slate', label: status }
  }
}

export function ledgerTypeMeta(type: LedgerType): StatusMeta {
  switch (type) {
    case 'sale':
      return { tone: 'green', label: 'Sale' }
    case 'withdrawal':
      return { tone: 'blue', label: 'Withdrawal' }
    case 'withdrawal_reversal':
      return { tone: 'amber', label: 'Withdrawal reversal' }
    case 'adjustment':
      return { tone: 'slate', label: 'Adjustment' }
    case 'clip_reward':
      return { tone: 'green', label: 'Clip reward' }
    default:
      return { tone: 'slate', label: type }
  }
}
