import type { StatusTone } from '../../../../components/ui/StatusPill'
import type {
  ReconciliationAutoAction,
  ReconciliationFindingRow,
  ReconciliationKind,
  ReconciliationSeverity,
} from '../../lib/types'

export interface ReconciliationMeta {
  tone: StatusTone
  label: string
}

export function reconciliationKindMeta(kind: string | null | undefined): ReconciliationMeta {
  switch (kind) {
    case 'ledger_invariant':
      return { tone: 'red', label: 'Ledger invariant' }
    case 'capture_coverage':
      return { tone: 'amber', label: 'Capture coverage' }
    case 'order_symmetry':
      return { tone: 'amber', label: 'Order symmetry' }
    case 'withdrawal_debits':
      return { tone: 'amber', label: 'Withdrawal debits' }
    case 'fee_snapshot':
      return { tone: 'blue', label: 'Fee snapshot' }
    case 'dangling_identifier':
      return { tone: 'amber', label: 'Dangling reference' }
    case 'revenue_crosscheck':
      return { tone: 'blue', label: 'Revenue cross-check' }
    case 'orphan_payments':
      return { tone: 'amber', label: 'Orphan payment' }
    default:
      return { tone: 'slate', label: kind ?? 'Unknown' }
  }
}

export function reconciliationSeverityMeta(severity: ReconciliationSeverity | string | null | undefined): ReconciliationMeta {
  switch (severity) {
    case 'critical':
      return { tone: 'red', label: 'Critical' }
    case 'high':
      return { tone: 'amber', label: 'High' }
    case 'medium':
      return { tone: 'blue', label: 'Medium' }
    case 'low':
      return { tone: 'slate', label: 'Low' }
    default:
      return { tone: 'slate', label: severity ?? 'Unknown' }
  }
}

export function reconciliationEntityTypeLabel(entity_type: string | null | undefined): string {
  switch (entity_type) {
    case 'creator':
      return 'Creator'
    case 'product':
      return 'Product'
    case 'session':
      return 'Session'
    case 'order':
      return 'Order'
    case 'booking':
      return 'Booking'
    case 'payment':
      return 'Payment'
    case 'withdrawal':
      return 'Withdrawal'
    case 'platform':
      return 'Platform'
    default:
      return entity_type ?? '—'
  }
}

export function reconciliationAutoActionMeta(action: ReconciliationAutoAction | string | null | undefined): {
  label: string
  tone: StatusTone
} {
  switch (action) {
    case 'payment_refund':
      return { tone: 'blue', label: 'Refund payment' }
    case 'payment_fail':
      return { tone: 'amber', label: 'Fail payment' }
    case 'fee_snapshot_repair':
      return { tone: 'blue', label: 'Repair fee snapshot' }
    case 'manual':
      return { tone: 'slate', label: 'Manual note' }
    default:
      return { tone: 'slate', label: action ?? '—' }
  }
}

/** A short human note pulled from the finding's details (best-effort). */
export function reconciliationDetailsNote(row: ReconciliationFindingRow): string {
  const details = row.details
  if (!details || typeof details !== 'object') return ''
  if (typeof details.note === 'string' && details.note.trim()) return details.note.trim()
  const first = Object.values(details)[0]
  return typeof first === 'string' || typeof first === 'number' ? String(first) : ''
}

/**
 * What resolving this finding actually DOES — shown in the ResolutionModal so
 * the operator knows whether money will move before they type their note.
 */
export function reconciliationActionExplanation(kind: ReconciliationKind | string): string {
  switch (kind) {
    case 'capture_coverage':
      return 'Auto money move: refunds the captured orphan payment and reverses its (missing) net credit through the guarded refund engine.'
    case 'orphan_payments':
      return 'Auto money move: fails the stuck created/pending/authorized payment through the guarded fail engine.'
    case 'fee_snapshot':
      return 'Auto repair: recomputes the stored fee snapshot from the current platform settings and, if the ledger drifts, writes the exact adjustment.'
    default:
      return 'Manual note only — no state is changed. Fix the root cause through the relevant module first.'
  }
}