import type { Withdrawal } from '../../../lib/types'

export type { Paged } from '../../../lib/types'

/**
 * RPC contract (server-shaped wire types, snake_case):
 * - Table-returning RPCs (`admin_withdrawals`, `creator_transactions`) return
 *   a `{ rows, total_count }` envelope and are typed as `Paged<T>` on the client.
 * - Aggregate RPCs (`admin_withdrawal_stats`, `admin_platform_stats`) return a
 *   single jsonb object typed as `AdminWithdrawalStatsJson` and `AdminPlatformStats`.
 * - Aggregates are never window-bounded by `admin_withdrawals` rows: every
 *   platform stat is a limit-free window sum over the underlying tables.
 */

export interface AdminWithdrawal extends Withdrawal {
  creator_username: string | null
  creator_email: string | null
  total_count: number
}

export interface AdminWithdrawalStat {
  count: number
  amount: number
}

export interface AdminWithdrawalStatsJson {
  pending: AdminWithdrawalStat
  approved: AdminWithdrawalStat
  rejected: AdminWithdrawalStat
  completed: AdminWithdrawalStat
}

export interface AdminPlatformRange {
  from: string
  to: string
}

export interface AdminPlatformStats {
  generated_at: string
  range: AdminPlatformRange
  creators: { total: number; active: number; suspended: number }
  products: { draft: number; published: number; archived: number }
  sessions: { active: number; inactive: number; archived: number }
  orders: { paid_count: number; gross_amount: number }
  bookings: { confirmed_count: number; gross_amount: number }
  gross_volume: number
  platform_take: number
  balances_total: number
  pending_withdrawals: AdminWithdrawalStat
  open_reconciliation_findings: number
  aged_payments: number
}

export type ReviewWithdrawalAction = 'approve' | 'reject'

export interface ReviewWithdrawalResult {
  ok: boolean
  status?: string
  unchanged?: boolean
  reversed?: boolean
  withdrawal_id?: string
  error?: string
}

export type AdminPinErrorCode =
  | 'invalid_pin_format'
  | 'invalid_pin'
  | 'pin_not_set'
  | 'pin_required'
  | 'pin_reused'
  | 'rate_limited'
  | 'not_authorized'