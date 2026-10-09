import type { AmountTone } from '../../../../components/ui/Amount'
import type { StatusTone } from '../../../../components/ui/StatusPill'
import type { LedgerReferenceType, LedgerType } from '../../lib/types'

export interface FinanceMeta {
  tone: StatusTone
  label: string
}

/** Ledger entry type chip colours — credit-like rows green, debit-like slate. */
export function ledgerTypeMeta(type: LedgerType | string | null | undefined): FinanceMeta {
  switch (type) {
    case 'sale':
      return { tone: 'green', label: 'Sale' }
    case 'withdrawal':
      return { tone: 'slate', label: 'Withdrawal' }
    case 'withdrawal_reversal':
      return { tone: 'blue', label: 'Reversal' }
    case 'adjustment':
      return { tone: 'amber', label: 'Adjustment' }
    case 'clip_reward':
      return { tone: 'green', label: 'Clip reward' }
    default:
      return { tone: 'slate', label: type ?? 'Unknown' }
  }
}

/** Absolute sign of a ledger amount regardless of type (used for row colour). */
export function ledgerSignTone(amount: number | null | undefined): AmountTone {
  const n = Number(amount ?? 0)
  if (n > 0) return 'positive'
  if (n < 0) return 'negative'
  return 'default'
}

/** Drill target for a ledger reference — adjustments have none (null ref). */
export function ledgerReferenceHref(
  referenceType: LedgerReferenceType | string | null | undefined,
  referenceId: string | null | undefined,
): string | null {
  if (!referenceId) return null
  switch (referenceType) {
    case 'order':
      return `/admin/orders/${referenceId}`
    case 'booking':
      return `/admin/bookings/${referenceId}`
    case 'withdrawal':
      return `/admin/withdrawals/${referenceId}`
    default:
      return null
  }
}

/** Sort keys the Balances sheet can be ordered by (p_sort whitelist). */
export const BALANCE_SORT_KEYS: readonly { value: string; label: string }[] = [
  { value: 'balance', label: 'Balance (high → low)' },
  { value: 'pending', label: 'Pending holds (high → low)' },
  { value: 'name', label: 'Name (A → Z)' },
]