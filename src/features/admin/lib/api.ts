import { PAGE_SIZE } from '../../../lib/api'
import { supabase } from '../../../lib/supabase'
import { adminRpcError } from './errors'
import type {
  AdminAuditExportRow,
  AdminAuditRow,
AdminAutoDMAuditRow,
  AdminAutoDMRequest,
  AdminAutoDMRequestDetail,
  AdminAutoDMStatsJson,
  AdminBalanceRow,
  AdminBalancesTotalsJson,
  AdminBookingDetail,
  AdminBookingRow,
  AdminCreator,
  AdminCreatorAuditRow,
  AdminCreatorDetail,
  AdminOrderCohort,
  AdminOrderDetail,
  AdminOrderRow,
  AdminPaymentDetail,
  AdminPaymentRow,
  AdminPlatformStats,
  AdminProduct,
  AdminProductDetail,
  AdminProfitJson,
  AdminRevenueSummaryJson,
  AdminSession,
  AdminSessionDetail,
  AdminSettingsDraft,
  AdminTransactionRow,
  AdminTransactionsTotalsJson,
  AdminWithdrawal,
  AdminWithdrawalDetail,
  AdminWithdrawalStatsJson,
  AdjustmentWriteResult,
  AutoDMReviewAction,
  AutoDMWriteResult,
  BookingWriteResult,
  CatalogueWriteResult,
  CreatorWriteResult,
  Paged,
  PaymentWriteResult,
  ReconciliationFindingsList,
  ReconciliationFindingRow,
  ReconciliationResolveResult,
  ReconciliationSweepResult,
  ReviewWithdrawalAction,
  SettingsWriteResult,
  WithdrawalWriteResult,
} from './types'

export async function fetchAdminWithdrawals(input: {
  status?: string | null
  search?: string | null
  from?: string | null
  to?: string | null
  creator?: string | null
  page?: number
  pageSize?: number
}): Promise<Paged<AdminWithdrawal>> {
  const pageSize = input.pageSize ?? PAGE_SIZE
  const page = input.page ?? 0
  const { data, error } = await supabase.rpc('admin_withdrawals', {
    p_status: input.status || null,
    p_limit: pageSize,
    p_offset: page * pageSize,
    p_search: input.search?.trim() || null,
    p_from: input.from ?? null,
    p_to: input.to ?? null,
    p_creator: input.creator?.trim() || null,
  })
  if (error) throw adminRpcError(error)
  const rows = (data ?? []) as AdminWithdrawal[]
  return { rows, total: Number(rows[0]?.total_count ?? 0) }
}

export async function fetchAdminWithdrawal(id: string): Promise<AdminWithdrawalDetail | null> {
  const { data, error } = await supabase.rpc('admin_withdrawal', { p_id: id })
  if (error) throw adminRpcError(error)
  return (data as AdminWithdrawalDetail | null) ?? null
}

export async function adminReviewWithdrawal(input: {
  withdrawal_id: string
  action: ReviewWithdrawalAction
  reason?: string | null
  pin_token: string
}): Promise<WithdrawalWriteResult> {
  const { data, error } = await supabase.rpc('admin_review_withdrawal', {
    p_withdrawal_id: input.withdrawal_id,
    p_action: input.action,
    p_reason: input.reason ?? null,
    p_pin_token: input.pin_token,
  })
  if (error) throw adminRpcError(error)
  const result = data as WithdrawalWriteResult
  if (!result?.ok) throw adminRpcError(result?.error)
  return result
}

export async function adminCompleteWithdrawal(input: {
  withdrawal_id: string
  reference_id: string
  pin_token: string
}): Promise<WithdrawalWriteResult> {
  const { data, error } = await supabase.rpc('admin_complete_withdrawal', {
    p_withdrawal_id: input.withdrawal_id,
    p_reference_id: input.reference_id,
    p_pin_token: input.pin_token,
  })
  if (error) throw adminRpcError(error)
  const result = data as WithdrawalWriteResult
  if (!result?.ok) throw adminRpcError(result?.error)
  return result
}

export async function fetchAdminWithdrawalStats(): Promise<AdminWithdrawalStatsJson> {
  const { data, error } = await supabase.rpc('admin_withdrawal_stats')
  if (error) throw adminRpcError(error)
  return data as AdminWithdrawalStatsJson
}

export async function fetchAdminPlatformStats(from: string, to: string): Promise<AdminPlatformStats> {
  const { data, error } = await supabase.rpc('admin_platform_stats', { p_from: from, p_to: to })
  if (error) throw adminRpcError(error)
  return data as AdminPlatformStats
}

export async function fetchAdminCreators(input: {
  search?: string
  status?: string
  role?: string
  page?: number
  pageSize?: number
}): Promise<Paged<AdminCreator>> {
  const pageSize = input.pageSize ?? PAGE_SIZE
  const page = input.page ?? 0
  const { data, error } = await supabase.rpc('admin_creators', {
    p_search: input.search?.trim() || null,
    p_status: input.status || 'all',
    p_role: input.role?.trim() || null,
    p_limit: pageSize,
    p_offset: page * pageSize,
  })
  if (error) throw adminRpcError(error)
  const rows = (data ?? []) as AdminCreator[]
  return { rows, total: Number(rows[0]?.total_count ?? 0) }
}

export async function fetchAdminCreator(id: string): Promise<AdminCreatorDetail> {
  const { data, error } = await supabase.rpc('admin_creator', { p_id: id })
  if (error) throw adminRpcError(error)
  return data as AdminCreatorDetail
}

export async function fetchAdminCreatorAudit(
  userId: string,
  page = 0,
  pageSize = PAGE_SIZE,
): Promise<Paged<AdminCreatorAuditRow>> {
  const { data, error } = await supabase.rpc('admin_creator_audit', {
    p_user_id: userId,
    p_limit: pageSize,
    p_offset: page * pageSize,
  })
  if (error) throw adminRpcError(error)
  const rows = (data ?? []) as AdminCreatorAuditRow[]
  return { rows, total: Number(rows[0]?.total_count ?? 0) }
}

export async function adminSetCreatorStatus(input: {
  user_id: string
  is_suspended: boolean
  pin_token: string
}): Promise<CreatorWriteResult> {
  const { data, error } = await supabase.rpc('admin_set_creator_status', {
    p_user_id: input.user_id,
    p_is_suspended: input.is_suspended,
    p_pin_token: input.pin_token,
  })
  if (error) throw adminRpcError(error)
  const result = data as CreatorWriteResult
  if (!result?.ok) throw adminRpcError(result?.error)
  return result
}

export async function adminSetRole(input: {
  user_id: string
  role: string
  pin_token: string
}): Promise<CreatorWriteResult> {
  const { data, error } = await supabase.rpc('admin_set_role', {
    p_user_id: input.user_id,
    p_role: input.role,
    p_pin_token: input.pin_token,
  })
  if (error) throw adminRpcError(error)
  const result = data as CreatorWriteResult
  if (!result?.ok) throw adminRpcError(result?.error)
  return result
}

export async function adminSetStorefrontVisible(input: {
  user_id: string
  visible: boolean
  pin_token: string
}): Promise<CreatorWriteResult> {
  const { data, error } = await supabase.rpc('admin_set_storefront_visible', {
    p_user_id: input.user_id,
    p_visible: input.visible,
    p_pin_token: input.pin_token,
  })
  if (error) throw adminRpcError(error)
  const result = data as CreatorWriteResult
  if (!result?.ok) throw adminRpcError(result?.error)
  return result
}

export async function fetchAdminProducts(input: {
  search?: string
  status?: string
  priceMin?: number | null
  priceMax?: number | null
  page?: number
  pageSize?: number
}): Promise<Paged<AdminProduct>> {
  const pageSize = input.pageSize ?? PAGE_SIZE
  const page = input.page ?? 0
  const { data, error } = await supabase.rpc('admin_products', {
    p_search: input.search?.trim() || null,
    p_status: input.status || 'all',
    p_creator: null,
    p_price_min: input.priceMin ?? null,
    p_price_max: input.priceMax ?? null,
    p_limit: pageSize,
    p_offset: page * pageSize,
  })
  if (error) throw adminRpcError(error)
  const rows = (data ?? []) as AdminProduct[]
  return { rows, total: Number(rows[0]?.total_count ?? 0) }
}

export async function fetchAdminProduct(id: string): Promise<AdminProductDetail> {
  const { data, error } = await supabase.rpc('admin_product', { p_id: id })
  if (error) throw adminRpcError(error)
  return data as AdminProductDetail
}

export async function fetchAdminSessions(input: {
  search?: string
  status?: string
  page?: number
  pageSize?: number
}): Promise<Paged<AdminSession>> {
  const pageSize = input.pageSize ?? PAGE_SIZE
  const page = input.page ?? 0
  const { data, error } = await supabase.rpc('admin_sessions', {
    p_search: input.search?.trim() || null,
    p_status: input.status || 'all',
    p_creator: null,
    p_limit: pageSize,
    p_offset: page * pageSize,
  })
  if (error) throw adminRpcError(error)
  const rows = (data ?? []) as AdminSession[]
  return { rows, total: Number(rows[0]?.total_count ?? 0) }
}

export async function fetchAdminSession(id: string): Promise<AdminSessionDetail> {
  const { data, error } = await supabase.rpc('admin_session', { p_id: id })
  if (error) throw adminRpcError(error)
  return data as AdminSessionDetail
}

export async function adminModerateProduct(input: {
  product_id: string
  status?: string | null
  is_featured?: boolean | null
  is_bestseller?: boolean | null
  pin_token: string
}): Promise<CatalogueWriteResult> {
  const { data, error } = await supabase.rpc('admin_moderate_product', {
    p_product_id: input.product_id,
    p_status: input.status ?? null,
    p_is_featured: input.is_featured ?? null,
    p_is_bestseller: input.is_bestseller ?? null,
    p_pin_token: input.pin_token,
  })
  if (error) throw adminRpcError(error)
  const result = data as CatalogueWriteResult
  if (!result?.ok) throw adminRpcError(result?.error)
  return result
}

export async function adminModerateSession(input: {
  session_id: string
  status?: string | null
  is_featured?: boolean | null
  is_bestseller?: boolean | null
  pin_token: string
}): Promise<CatalogueWriteResult> {
  const { data, error } = await supabase.rpc('admin_moderate_session', {
    p_session_id: input.session_id,
    p_status: input.status ?? null,
    p_is_featured: input.is_featured ?? null,
    p_is_bestseller: input.is_bestseller ?? null,
    p_pin_token: input.pin_token,
  })
  if (error) throw adminRpcError(error)
  const result = data as CatalogueWriteResult
  if (!result?.ok) throw adminRpcError(result?.error)
  return result
}

export async function fetchAdminOrders(input: {
  search?: string
  status?: string | null
  paymentStatus?: string | null
  from?: string | null
  to?: string | null
  creator?: string | null
  page?: number
  pageSize?: number
}): Promise<Paged<AdminOrderRow>> {
  const pageSize = input.pageSize ?? PAGE_SIZE
  const page = input.page ?? 0
  const { data, error } = await supabase.rpc('admin_orders', {
    p_search: input.search?.trim() || null,
    p_status: input.status || 'all',
    p_payment_status: input.paymentStatus ?? null,
    p_from: input.from ?? null,
    p_to: input.to ?? null,
    p_creator: input.creator?.trim() || null,
    p_page: page,
    p_limit: pageSize,
  })
  if (error) throw adminRpcError(error)
  const rows = (data ?? []) as AdminOrderRow[]
  return { rows, total: Number(rows[0]?.total_count ?? 0) }
}

export async function fetchAdminOrder(id: string): Promise<AdminOrderDetail> {
  const { data, error } = await supabase.rpc('admin_order', { p_id: id })
  if (error) throw adminRpcError(error)
  return data as AdminOrderDetail
}

export async function fetchAdminOrderCohorts(input: {
  search?: string
  from?: string | null
  to?: string | null
  creator?: string | null
  limit?: number
}): Promise<Paged<AdminOrderCohort>> {
  const { data, error } = await supabase.rpc('admin_order_cohorts', {
    p_search: input.search?.trim() || null,
    p_from: input.from ?? null,
    p_to: input.to ?? null,
    p_creator: input.creator?.trim() || null,
    p_limit: input.limit ?? 10,
  })
  if (error) throw adminRpcError(error)
  const rows = (data ?? []) as AdminOrderCohort[]
  return { rows, total: Number(rows[0]?.total_count ?? 0) }
}

export async function fetchAdminBookings(input: {
  search?: string
  status?: string | null
  scope?: string | null
  from?: string | null
  to?: string | null
  creator?: string | null
  slotFlag?: string | null
  page?: number
  pageSize?: number
}): Promise<Paged<AdminBookingRow>> {
  const pageSize = input.pageSize ?? PAGE_SIZE
  const page = input.page ?? 0
  const { data, error } = await supabase.rpc('admin_bookings', {
    p_search: input.search?.trim() || null,
    p_status: input.status || 'all',
    p_scope: input.scope || 'all',
    p_from: input.from ?? null,
    p_to: input.to ?? null,
    p_creator: input.creator?.trim() || null,
    p_slot_flag: input.slotFlag || 'all',
    p_page: page,
    p_limit: pageSize,
  })
  if (error) throw adminRpcError(error)
  const rows = (data ?? []) as AdminBookingRow[]
  return { rows, total: Number(rows[0]?.total_count ?? 0) }
}

export async function fetchAdminBooking(id: string): Promise<AdminBookingDetail> {
  const { data, error } = await supabase.rpc('admin_booking', { p_id: id })
  if (error) throw adminRpcError(error)
  return data as AdminBookingDetail
}

export async function adminConfirmBooking(input: {
  booking_id: string
  pin_token: string
}): Promise<BookingWriteResult> {
  const { data, error } = await supabase.rpc('admin_confirm_booking', {
    p_booking_id: input.booking_id,
    p_pin_token: input.pin_token,
  })
  if (error) throw adminRpcError(error)
  const result = data as BookingWriteResult
  if (!result?.ok) throw adminRpcError(result?.error)
  return result
}

export async function adminCancelBooking(input: {
  booking_id: string
  reason: string
  pin_token: string
}): Promise<BookingWriteResult> {
  const { data, error } = await supabase.rpc('admin_cancel_booking', {
    p_booking_id: input.booking_id,
    p_reason: input.reason,
    p_pin_token: input.pin_token,
  })
  if (error) throw adminRpcError(error)
  const result = data as BookingWriteResult
  if (!result?.ok) throw adminRpcError(result?.error)
  return result
}

export async function adminCompleteBooking(input: {
  booking_id: string
  pin_token: string
  notes?: string | null
}): Promise<BookingWriteResult> {
  const { data, error } = await supabase.rpc('admin_complete_booking', {
    p_booking_id: input.booking_id,
    p_pin_token: input.pin_token,
    p_notes: input.notes ?? null,
  })
  if (error) throw adminRpcError(error)
  const result = data as BookingWriteResult
  if (!result?.ok) throw adminRpcError(result?.error)
  return result
}

export async function fetchAdminPayments(input: {
  search?: string
  status?: string
  type?: string
  from?: string | null
  to?: string | null
  page?: number
  pageSize?: number
}): Promise<Paged<AdminPaymentRow>> {
  const pageSize = input.pageSize ?? PAGE_SIZE
  const page = input.page ?? 0
  const { data, error } = await supabase.rpc('admin_payments', {
    p_search: input.search?.trim() || null,
    p_status: input.status || 'all',
    p_type: input.type || 'all',
    p_from: input.from ?? null,
    p_to: input.to ?? null,
    p_page: page,
    p_limit: pageSize,
  })
  if (error) throw adminRpcError(error)
  const rows = (data ?? []) as AdminPaymentRow[]
  return { rows, total: Number(rows[0]?.total_count ?? 0) }
}

export async function fetchAdminPayment(id: string): Promise<AdminPaymentDetail> {
  const { data, error } = await supabase.rpc('admin_payment', { p_id: id })
  if (error) throw adminRpcError(error)
  return data as AdminPaymentDetail
}

export async function adminCapturePayment(input: {
  payment_id: string
  pin_token: string
}): Promise<PaymentWriteResult> {
  const { data, error } = await supabase.rpc('admin_capture_payment', {
    p_payment_id: input.payment_id,
    p_pin_token: input.pin_token,
  })
  if (error) throw adminRpcError(error)
  const result = data as PaymentWriteResult
  if (!result?.ok) throw adminRpcError(result?.error)
  return result
}

export async function adminFailPayment(input: {
  payment_id: string
  reason?: string | null
  pin_token: string
}): Promise<PaymentWriteResult> {
  const { data, error } = await supabase.rpc('admin_fail_payment', {
    p_payment_id: input.payment_id,
    p_reason: input.reason ?? null,
    p_pin_token: input.pin_token,
  })
  if (error) throw adminRpcError(error)
  const result = data as PaymentWriteResult
  if (!result?.ok) throw adminRpcError(result?.error)
  return result
}

export async function adminRefundPayment(input: {
  payment_id: string
  reason: string
  pin_token: string
}): Promise<PaymentWriteResult> {
  const { data, error } = await supabase.rpc('admin_refund_payment', {
    p_payment_id: input.payment_id,
    p_reason: input.reason,
    p_pin_token: input.pin_token,
  })
  if (error) throw adminRpcError(error)
  const result = data as PaymentWriteResult
  if (!result?.ok) throw adminRpcError(result?.error)
  return result
}

export async function fetchAdminTransactions(input: {
  type?: string
  from?: string | null
  to?: string | null
  creator?: string | null
  search?: string | null
  page?: number
  pageSize?: number
}): Promise<Paged<AdminTransactionRow>> {
  const pageSize = input.pageSize ?? PAGE_SIZE
  const page = input.page ?? 0
  const { data, error } = await supabase.rpc('admin_transactions', {
    p_type: input.type || 'all',
    p_from: input.from ?? null,
    p_to: input.to ?? null,
    p_creator: input.creator ?? null,
    p_search: input.search?.trim() || null,
    p_page: page,
    p_limit: pageSize,
  })
  if (error) throw adminRpcError(error)
  const rows = (data ?? []) as AdminTransactionRow[]
  return { rows, total: Number(rows[0]?.total_count ?? 0) }
}

export async function fetchAdminTransactionsTotals(input: {
  type?: string
  from?: string | null
  to?: string | null
  creator?: string | null
  search?: string | null
}): Promise<AdminTransactionsTotalsJson> {
  const { data, error } = await supabase.rpc('admin_transactions_totals', {
    p_type: input.type || 'all',
    p_from: input.from ?? null,
    p_to: input.to ?? null,
    p_creator: input.creator ?? null,
    p_search: input.search?.trim() || null,
  })
  if (error) throw adminRpcError(error)
  return data as AdminTransactionsTotalsJson
}

export async function fetchAdminBalances(input: {
  search?: string
  sort?: string
  page?: number
  pageSize?: number
}): Promise<Paged<AdminBalanceRow>> {
  const pageSize = input.pageSize ?? PAGE_SIZE
  const page = input.page ?? 0
  const { data, error } = await supabase.rpc('admin_balances', {
    p_search: input.search?.trim() || null,
    p_sort: input.sort || 'balance',
    p_page: page,
    p_limit: pageSize,
  })
  if (error) throw adminRpcError(error)
  const rows = (data ?? []) as AdminBalanceRow[]
  return { rows, total: Number(rows[0]?.total_count ?? 0) }
}

export async function fetchAdminBalancesTotals(): Promise<AdminBalancesTotalsJson> {
  const { data, error } = await supabase.rpc('admin_balances_totals')
  if (error) throw adminRpcError(error)
  return data as AdminBalancesTotalsJson
}

export async function adminAddAdjustment(input: {
  creator_id: string
  amount: number
  reason: string
  pin_token: string
}): Promise<AdjustmentWriteResult> {
  const { data, error } = await supabase.rpc('admin_add_adjustment', {
    p_creator_id: input.creator_id,
    p_amount: input.amount,
    p_reason: input.reason,
    p_pin_token: input.pin_token,
  })
  if (error) throw adminRpcError(error)
  const result = data as AdjustmentWriteResult
  if (!result?.ok) throw adminRpcError(result?.error)
  return result
}

export async function fetchAdminReconciliationFindings(input: {
  status?: string
  kind?: string
  page?: number
  pageSize?: number
}): Promise<ReconciliationFindingsList> {
  const pageSize = input.pageSize ?? PAGE_SIZE
  const page = input.page ?? 0
  const { data, error } = await supabase.rpc('admin_reconciliation_findings', {
    p_status: input.status || 'open',
    p_kind: input.kind || 'all',
    p_page: page,
    p_limit: pageSize,
  })
  if (error) throw adminRpcError(error)
  const rows = (data ?? []) as ReconciliationFindingRow[]
  return {
    rows,
    total: Number(rows[0]?.total_count ?? 0),
    summary: rows[0]?.summary ?? null,
  }
}

/** OP sweep: runs the full reconciliation check catalogue. */
export async function adminRunReconciliation(since?: string | null): Promise<ReconciliationSweepResult> {
  const { data, error } = await supabase.rpc('admin_run_reconciliation', { p_since: since ?? null })
  if (error) throw adminRpcError(error)
  const result = data as ReconciliationSweepResult
  if (!result?.ok) throw adminRpcError('reconciliation_sweep_failed')
  return result
}

export async function adminResolveReconciliationFinding(input: {
  finding_id: string
  resolution: string
  pin_token: string
}): Promise<ReconciliationResolveResult> {
  const { data, error } = await supabase.rpc('admin_resolve_finding', {
    p_finding_id: input.finding_id,
    p_resolution: input.resolution,
    p_pin_token: input.pin_token,
  })
  if (error) throw adminRpcError(error)
  const result = data as ReconciliationResolveResult
  if (!result?.ok) throw adminRpcError(result?.error)
  return result
}

/** FIN-class settings write. A version_conflict is NOT thrown — the result is
 *  returned with the live row attached so the caller can offer an explicit
 *  refresh instead of silently clobbering (optimistic-lock contract). */
export async function adminUpdateSettings(input: {
  draft: AdminSettingsDraft
  version: number
  pin_token: string
}): Promise<SettingsWriteResult> {
  const { data, error } = await supabase.rpc('update_platform_settings', {
    p_commission_rate: input.draft.commission_rate,
    p_transaction_fee_rate: input.draft.transaction_fee_rate,
    p_minimum_withdrawal_amount: input.draft.minimum_withdrawal_amount,
    p_admin_pin_expiry_minutes: input.draft.admin_pin_expiry_minutes,
    p_audit_retention_days: input.draft.audit_retention_days,
    p_operational_captured_age_hours: input.draft.operational_captured_age_hours,
    p_operational_approved_age_days: input.draft.operational_approved_age_days,
    p_profit_margin_rate: input.draft.profit_margin_rate,
    p_razorpay_fee_rate: input.draft.razorpay_fee_rate,
    p_version: input.version,
    p_pin_token: input.pin_token,
  })
  if (error) throw adminRpcError(error)
  const result = (data ?? { ok: false, error: 'settings_not_found' }) as SettingsWriteResult
  if (!result?.ok && result?.error !== 'version_conflict') throw adminRpcError(result?.error)
  return result
}

// --- Phase 14: Revenue & Profit reporting (admin_revenue_summary / admin_profit) ---

export interface AdminReportingRange {
  from: string
  to: string
}

export interface AdminReportingOptions extends AdminReportingRange {
  bucket?: 'day' | 'week' | 'month'
  creator?: string | null
  product?: string | null
  session?: string | null
}

export async function fetchAdminRevenueSummary(
  input: AdminReportingOptions,
): Promise<AdminRevenueSummaryJson> {
  const { data, error } = await supabase.rpc('admin_revenue_summary', {
    p_from: input.from,
    p_to: input.to,
    p_bucket: input.bucket ?? 'day',
    p_creator: input.creator ?? null,
    p_product: input.product ?? null,
    p_session: input.session ?? null,
  })
  if (error) throw adminRpcError(error)
  return data as AdminRevenueSummaryJson
}

export async function fetchAdminProfit(input: AdminReportingRange & { bucket?: 'day' | 'week' | 'month' }): Promise<AdminProfitJson> {
  const { data, error } = await supabase.rpc('admin_profit', {
    p_from: input.from,
    p_to: input.to,
    p_bucket: input.bucket ?? 'day',
  })
  if (error) throw adminRpcError(error)
  return data as AdminProfitJson
}

/* ---------------------------------------------------------------------------
 * Phase 15 — Global Audit Log (admin_audit viewer + admin_audit_export)
 * ------------------------------------------------------------------------- */

export async function fetchAdminAudit(input: {
  action?: string | null
  actor?: string | null
  entityType?: string | null
  from?: string | null
  to?: string | null
  search?: string | null
  page?: number
  pageSize?: number
}): Promise<Paged<AdminAuditRow>> {
  const pageSize = input.pageSize ?? PAGE_SIZE
  const page = input.page ?? 0
  const { data, error } = await supabase.rpc('admin_audit', {
    p_action: input.action ?? null,
    p_actor: input.actor?.trim() || null,
    p_entity_type: input.entityType ?? null,
    p_entity_id: null,
    p_from: input.from ?? null,
    p_to: input.to ?? null,
    p_page: page,
    p_limit: pageSize,
    p_search: input.search?.trim() || null,
  })
  if (error) throw adminRpcError(error)
  const rows = (data ?? []) as AdminAuditRow[]
  return { rows, total: Number(rows[0]?.total_count ?? 0) }
}

/** SEC WRITE: PIN-gated, server-bounded CSV-safe audit export. */
export async function fetchAdminAuditExport(
  from: string,
  to: string,
  pinToken: string,
): Promise<AdminAuditExportRow[]> {
  const { data, error } = await supabase.rpc('admin_audit_export', {
    p_from: from,
    p_to: to,
    p_pin_token: pinToken,
  })
  if (error) throw adminRpcError(error)
  return (data ?? []) as AdminAuditExportRow[]
}

// ---------------------------------------------------------------------------
// AutoDM access requests
// ---------------------------------------------------------------------------

/** Admin review queue: searchable, status/date filterable, paged. */
export async function fetchAdminAutoDMRequests(input: {
  search?: string | null
  status?: string | null
  from?: string | null
  to?: string | null
  page?: number
  pageSize?: number
}): Promise<Paged<AdminAutoDMRequest>> {
  const pageSize = input.pageSize ?? PAGE_SIZE
  const page = input.page ?? 0
  const { data, error } = await supabase.rpc('admin_autodm_requests', {
    p_status: input.status || 'all',
    p_limit: pageSize,
    p_offset: page * pageSize,
    p_search: input.search?.trim() || null,
    p_from: input.from ?? null,
    p_to: input.to ?? null,
  })
  if (error) throw adminRpcError(error)
  const rows = (data ?? []) as AdminAutoDMRequest[]
  return { rows, total: Number(rows[0]?.total_count ?? 0) }
}

/** Queue counters for the header. */
export async function fetchAdminAutoDMStats(): Promise<AdminAutoDMStatsJson> {
  const { data, error } = await supabase.rpc('admin_autodm_stats')
  if (error) throw adminRpcError(error)
  const stats = data as AdminAutoDMStatsJson | null
  return {
    pending: Number(stats?.pending ?? 0),
    approved: Number(stats?.approved ?? 0),
    rejected: Number(stats?.rejected ?? 0),
    total: Number(stats?.total ?? 0),
    oldest_pending_at: stats?.oldest_pending_at ?? null,
  }
}

/** Approve or reject a pending request. Returns the envelope rather than
 *  throwing on an expected refusal (e.g. someone else decided it first). */
export async function adminReviewAutoDMRequest(input: {
  request_id: string
  action: AutoDMReviewAction
  admin_note?: string | null
}): Promise<AutoDMWriteResult> {
  const { data, error } = await supabase.rpc('admin_review_autodm_request', {
    p_request_id: input.request_id,
    p_action: input.action,
    p_admin_note: input.admin_note ?? null,
  })
  if (error) throw adminRpcError(error)
  return (data as AutoDMWriteResult | null) ?? { ok: false }
}

/** Audit trail for a single request. */
export async function fetchAdminAutoDMRequestAudit(id: string): Promise<AdminAutoDMAuditRow[]> {
  const { data, error } = await supabase.rpc('admin_autodm_request_audit', { p_request_id: id })
  if (error) throw adminRpcError(error)
  return (data ?? []) as AdminAutoDMAuditRow[]
}

/** Single request with creator profile + every prior attempt. NULL when gone. */
export async function fetchAdminAutoDMRequest(id: string): Promise<AdminAutoDMRequestDetail | null> {
  const { data, error } = await supabase.rpc('admin_autodm_request', { p_request_id: id })
  if (error) throw adminRpcError(error)
  return (data as AdminAutoDMRequestDetail | null) ?? null
}