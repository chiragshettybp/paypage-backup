import type { AdminPlatformStats, AdminWithdrawal } from '../../lib/types'

export const CAPTURED_STALE_MS = 24 * 60 * 60 * 1000
export const APPROVED_STALE_MS = 7 * 24 * 60 * 60 * 1000

export type AlertSeverity = 'danger' | 'warning' | 'success' | 'info'

export interface OverviewAlert {
  id: string
  severity: AlertSeverity
  title: string
  detail: string
  value: string
  href: string
  hrefLabel: string
  available: boolean
}

export interface AlertsInput {
  stats: AdminPlatformStats
  approvedRows: readonly AdminWithdrawal[]
  approvedUnavailable?: boolean
  now?: number
}

function plural(count: number, word: string): string {
  return `${word}${count === 1 ? '' : 's'}`
}

export function deriveAlerts({ stats, approvedRows, approvedUnavailable = false, now = Date.now() }: AlertsInput): OverviewAlert[] {
  const staleCutoff = now - APPROVED_STALE_MS
  const staleApproved = approvedUnavailable
    ? 0
    : approvedRows.filter(
        (row) => row.status === 'approved' && (!row.reviewed_at || new Date(row.reviewed_at).getTime() < staleCutoff),
      ).length

  const captured = stats.aged_payments ?? 0
  const findings = stats.open_reconciliation_findings ?? 0

  return [
    {
      id: 'payments-captured',
      severity: captured > 0 ? 'danger' : 'success',
      title: 'Payments awaiting completion',
      detail:
        captured > 0
          ? `${captured} ${plural(captured, 'payment')} captured more than 24h ago and not completed.`
          : 'No captured payment has been awaiting completion for more than 24h.',
      value: captured > 0 ? String(captured) : 'Clear',
      href: '/admin?view=payments',
      hrefLabel: 'Open payments',
      available: true,
    },
    {
      id: 'withdrawals-approved',
      severity: approvedUnavailable ? 'info' : staleApproved > 0 ? 'warning' : 'success',
      title: 'Approved withdrawals pending payout',
      detail: approvedUnavailable
        ? 'The approved review queue could not be read. Try refreshing the page.'
        : staleApproved > 0
          ? `${staleApproved} approved ${plural(staleApproved, 'withdrawal')} older than 7 days in the review queue.`
          : 'No approved withdrawal in the review queue is older than 7 days.',
      value: approvedUnavailable ? '—' : staleApproved > 0 ? String(staleApproved) : 'Clear',
      href: '/admin?view=withdrawals&status=approved',
      hrefLabel: 'Open withdrawals',
      available: !approvedUnavailable,
    },
    {
      id: 'reconciliation',
      severity: findings > 0 ? 'warning' : 'success',
      title: 'Reconciliation findings',
      detail:
        findings > 0
          ? `${findings} open reconciliation ${plural(findings, 'finding')}.`
          : 'No open reconciliation findings.',
      value: findings > 0 ? String(findings) : 'Clear',
      href: '/admin?view=reconciliation',
      hrefLabel: 'Open reconciliation',
      available: true,
    },
    {
      id: 'payment-webhooks',
      severity: 'info',
      title: 'Payment webhook strikes',
      detail: 'Webhook delivery monitoring isn’t available in PayPage yet.',
      value: '—',
      href: '/admin?view=payments',
      hrefLabel: 'Open payments',
      available: false,
    },
  ]
}

export function isPlatformStatsEmpty(stats: AdminPlatformStats): boolean {
  return (
    (stats.creators?.total ?? 0) === 0 &&
    (stats.products?.published ?? 0) === 0 &&
    (stats.sessions?.active ?? 0) === 0 &&
    (stats.orders?.paid_count ?? 0) === 0 &&
    (stats.bookings?.confirmed_count ?? 0) === 0 &&
    (stats.balances_total ?? 0) === 0 &&
    (stats.pending_withdrawals?.count ?? 0) === 0 &&
    (stats.open_reconciliation_findings ?? 0) === 0 &&
    (stats.aged_payments ?? 0) === 0
  )
}
