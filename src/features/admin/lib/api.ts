import { PAGE_SIZE } from '../../../lib/api'
import { supabase } from '../../../lib/supabase'
import { adminRpcError } from './errors'
import type {
  AdminApproveVerification,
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
  AdminClipApproveDryRun,
  AdminClipApproveError,
  AdminClipApproveSuccess,
  AdminClipCampaign,
  AdminClipCampaignDetail,
  AdminClipCampaignInput,
  AdminClipCampaignList,
  AdminClipCampaignReport,
  AdminClipCampaignReportResult,
  AdminClipCampaignWriteResult,
  AdminClipCampaignWriteSuccess,
  AdminClipCloseResult,
  AdminClipCloseSuccess,
  AdminClipDetailResult,
  AdminClipQueueResult,
  AdminClipQueueStats,
  AdminClipRemoveParticipantSuccess,
  AdminClipReviewWriteSuccess,
  AdminClipRotateCodeSuccess,
  AdminClipRow,
  AdminClipSetViewsResult,
  AdminClipSetViewsSuccess,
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
import type { ClipSortDir, ClipSortKey } from './types'
import { STORAGE_BUCKETS } from '../../../lib/constants'
import type {
  ClipChecklist,
  ClipRejectionReason,
  SupportAttachment,
  SupportCategory,
  SupportFaqArticle,
  SupportMacro,
  SupportMessage,
  SupportPriority,
  SupportSettings,
  SupportSuggestedQuestion,
  SupportTicket,
  SupportTicketEvent,
  SupportTicketStatus,
} from '../../../lib/types'
import type { ClipClippedSummary } from '../../../features/clips/lib/types'

/** The triage checklist a review action may carry. Optional everywhere: omitting
 *  it tells the server to leave any stored checklist alone. */
export type AdminClipReviewWriteInput = ClipChecklist | null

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
  pin_token: string | null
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
  pin_token: string | null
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

/**
 * The creator's clipping money (Phase 10): campaigns joined, clips by status,
 * earned / locked / unlocked, plus per-participation money. The RPC is
 * self-or-admin, so an admin may pass any creator id; the payload is the same
 * shape the creator's own earnings header reads, derived from `clip_rewards`
 * at call time. A creator with no clipping history resolves to a zeroed
 * payload, never null - the section renders "no clipping activity" from that.
 */
export async function fetchAdminCreatorClips(creatorId: string): Promise<ClipClippedSummary> {
  const { data, error } = await supabase.rpc('creator_clipped_summary', { p_creator_id: creatorId })
  if (error) throw adminRpcError(error)
  const payload = data as (ClipClippedSummary & { ok?: boolean; error?: string }) | null
  if (!payload?.ok) throw adminRpcError(payload?.error)
  return payload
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
  pin_token: string | null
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
  pin_token: string | null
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
  pin_token: string | null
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
  pin_token: string | null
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
  pin_token: string | null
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
  pin_token: string | null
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
  pin_token: string | null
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
  pin_token: string | null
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
  pin_token: string | null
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
  pin_token: string | null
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
  pin_token: string | null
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
  pin_token: string | null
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
  pin_token: string | null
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
  pin_token: string | null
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
    p_clip_default_rate_per_1k_views: input.draft.clip_default_rate_per_1k_views,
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
  pinToken: string | null,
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

// ---------------------------------------------------------------------------
// Clipping campaigns
//
// The list RPC returns EVERY campaign in one `{ok, campaigns[]}` envelope - it
// is a small, bounded set by construction (one row per campaign, not per clip).
// Search, status filtering and paging are therefore applied client-side here so
// the rest of the app sees the same `Paged<T>` shape as the other 15 admin
// lists.
//
// Column sorting is deliberately NOT done here: it is not part of the documented
// query key, so `ClipCampaignTable` applies `sortRows` to the page it renders.
// That scopes a sort to the visible page, which is the existing DataTable
// contract in this codebase.
// ---------------------------------------------------------------------------

/** Campaign list, newest first. `status` accepts a single status or `'all'`. */
export async function fetchAdminClipCampaigns(input: {
  search?: string | null
  status?: string | null
  page?: number
  pageSize?: number
  sortKey?: ClipSortKey
  sortDir?: ClipSortDir
}): Promise<Paged<AdminClipCampaign>> {
  const pageSize = input.pageSize ?? PAGE_SIZE
  const page = input.page ?? 0
  const status = input.status && input.status !== 'all' ? input.status : null

  const { data, error } = await supabase.rpc('admin_clip_list_campaigns', { p_status: status })
  if (error) throw adminRpcError(error)

  const payload = data as AdminClipCampaignList & { ok?: boolean; error?: string } | null
  if (payload?.ok !== true) throw adminRpcError(payload?.error)

  const all = payload.campaigns ?? []
  const needle = input.search?.trim().toLowerCase() ?? ''
  const filtered = needle ? all.filter((campaign) => campaign.title.toLowerCase().includes(needle)) : all

  // Sorting happens here rather than in the page because this function already
  // owns the client-side list derivation (search, filter, page): sorting has to
  // run before paging or page 2 would not continue page 1's order.
  const sorted = sortClipCampaigns(filtered, input.sortKey ?? 'title', input.sortDir ?? 'asc')
  const start = page * pageSize

  return { rows: sorted.slice(start, start + pageSize), total: sorted.length }
}

/** Comparable value per column. `null` sorts last in both directions, so a
 *  missing optional field never masquerades as the smallest value. */
const CLIP_SORT_VALUES: Record<ClipSortKey, (row: AdminClipCampaign) => number | string | null> = {
  title: (row) => row.title.toLowerCase(),
  status: (row) => row.status,
  budget_total: (row) => row.budget_total,
  payout_per_1k_views: (row) => row.payout_per_1k_views,
  starts_at: (row) => row.starts_at,
  participant_count: (row) => row.participant_count ?? 0,
}

/** Stable sort by one column. Ties fall back to title so paging stays
 *  deterministic rather than depending on the RPC's row order. */
export function sortClipCampaigns(
  rows: readonly AdminClipCampaign[],
  key: ClipSortKey,
  dir: ClipSortDir,
): AdminClipCampaign[] {
  const read = CLIP_SORT_VALUES[key]
  const factor = dir === 'desc' ? -1 : 1
  return rows
    .map((row, index) => ({ row, index }))
    .sort((a, b) => {
      const av = read(a.row)
      const bv = read(b.row)
      if (av === null && bv === null) return a.index - b.index
      if (av === null) return 1
      if (bv === null) return -1
      if (av === bv) {
        const at = a.row.title.toLowerCase()
        const bt = b.row.title.toLowerCase()
        return at === bt ? a.index - b.index : at.localeCompare(bt)
      }
      return av < bv ? -factor : factor
    })
    .map((entry) => entry.row)
}

/** Report payload: the whole campaign financial report in one request. A
 *  missing campaign resolves to null (empty state, not an error); a real
 *  failure throws the mapped code. */
export async function fetchAdminClipCampaignReport(id: string): Promise<AdminClipCampaignReport | null> {
  const { data, error } = await supabase.rpc('admin_clip_campaign_report', { p_campaign_id: id })
  if (error) throw adminRpcError(error)
  const payload = data as AdminClipCampaignReportResult | null
  if (!payload || payload.ok !== true) {
    if (payload && payload.error === 'campaign_not_found') return null
    throw adminRpcError(payload?.error)
  }
  return payload
}

/** Drawer payload: the campaign, its participants and the Budget tab figures. */
export async function fetchAdminClipCampaign(id: string): Promise<AdminClipCampaignDetail | null> {
  const { data, error } = await supabase.rpc('admin_clip_get_campaign', { p_campaign_id: id })
  if (error) throw adminRpcError(error)
  const payload = data as AdminClipCampaignDetail & { ok?: boolean; error?: string } | null
  if (!payload || payload.ok !== true) return null
  return {
    campaign: payload.campaign,
    participants: payload.participants ?? [],
    budget: payload.budget,
    close_preview: payload.close_preview ?? null,
  }
}

/**
 * Every write below converts the `{ok:false}` arm into a mapped Error, so a
 * mutation only ever resolves or throws. The `pin_required` code is what the
 * PIN modal reacts to.
 */
function clipCampaignWrite(payload: AdminClipCampaignWriteResult | null): AdminClipCampaignWriteSuccess {
  if (!payload?.ok) throw adminRpcError(payload?.error)
  return payload
}

/** Create a draft. No PIN: a draft commits nothing and is invisible to creators. */
export async function adminCreateClipCampaign(
  payload: AdminClipCampaignInput,
): Promise<AdminClipCampaignWriteSuccess> {
  const { data, error } = await supabase.rpc('admin_clip_create_campaign', { p_payload: payload })
  if (error) throw adminRpcError(error)
  return clipCampaignWrite(data as AdminClipCampaignWriteResult | null)
}

/**
 * Partial update. `pin_token` is only required when `patch` names a financial
 * term - see `campaignMeta.ts` for the client-side mirror of that rule, which is
 * what decides whether the PIN modal opens at all.
 */
export async function adminUpdateClipCampaign(input: {
  campaign_id: string
  patch: Partial<AdminClipCampaignInput>
  pin_token?: string | null
}): Promise<AdminClipCampaignWriteSuccess> {
  const { data, error } = await supabase.rpc('admin_clip_update_campaign', {
    p_campaign_id: input.campaign_id,
    p_patch: input.patch,
    p_pin_token: input.pin_token ?? null,
  })
  if (error) throw adminRpcError(error)
  return clipCampaignWrite(data as AdminClipCampaignWriteResult | null)
}

/** Publish a draft, or resume a paused one. PIN required. */
export async function adminPublishClipCampaign(input: {
  campaign_id: string
  pin_token: string | null
}): Promise<AdminClipCampaignWriteSuccess> {
  const { data, error } = await supabase.rpc('admin_clip_publish_campaign', {
    p_campaign_id: input.campaign_id,
    p_pin_token: input.pin_token,
  })
  if (error) throw adminRpcError(error)
  return clipCampaignWrite(data as AdminClipCampaignWriteResult | null)
}

/** Pause a published campaign (reversible, unlocks nothing). PIN required. */
export async function adminPauseClipCampaign(input: {
  campaign_id: string
  pin_token: string | null
}): Promise<AdminClipCampaignWriteSuccess> {
  const { data, error } = await supabase.rpc('admin_clip_pause_campaign', {
    p_campaign_id: input.campaign_id,
    p_pin_token: input.pin_token,
  })
  if (error) throw adminRpcError(error)
  return clipCampaignWrite(data as AdminClipCampaignWriteResult | null)
}

/** Hard-delete an empty draft. PIN required; irreversible. The server reports a
 *  refusal as `campaign_not_deletable` plus a `reason`; a campaign with
 *  creators on it gets its own message, because "pause it instead" is the
 *  actionable advice and the generic refusal does not say that. */
export async function adminDeleteClipCampaign(input: {
  campaign_id: string
  pin_token: string | null
}): Promise<AdminClipCampaignWriteSuccess> {
  const { data, error } = await supabase.rpc('admin_clip_delete_campaign', {
    p_campaign_id: input.campaign_id,
    p_pin_token: input.pin_token,
  })
  if (error) throw adminRpcError(error)
  const payload = data as AdminClipCampaignWriteResult | null
  if (payload && !payload.ok && payload.error === 'campaign_not_deletable') {
    throw adminRpcError(
      payload.reason === 'has_participants' ? 'campaign_has_participants' : 'campaign_not_deletable',
    )
  }
  return clipCampaignWrite(payload)
}

/**
 * Admin participation mutations (docs §7). The creator-side counterparts live
 * in features/clips/lib/api.ts. Both are PIN-gated, so a failed PIN surfaces as
 * the `not_authorized` code and the PIN modal reopens with attempts remaining.
 */
export async function adminRotateClipCode(input: {
  participation_id: string
  pin_token: string | null
}): Promise<AdminClipRotateCodeSuccess> {
  const { data, error } = await supabase.rpc('admin_clip_rotate_code', {
    p_participation_id: input.participation_id,
    p_pin_token: input.pin_token,
  })
  if (error) throw adminRpcError(error)
  const payload = data as AdminClipRotateCodeSuccess | { ok: false; error: string } | null
  if (!payload?.ok) throw adminRpcError(payload?.error)
  return payload
}

/**
 * Force-removes a participant. Sets removed_by_admin and nothing else: no reward
 * is voided, no lock state changes and budget_committed is untouched (docs §12).
 * `reason` is required by the RPC and must be non-blank.
 */
export async function adminRemoveClipParticipant(input: {
  participation_id: string
  reason: string
  pin_token: string | null
}): Promise<AdminClipRemoveParticipantSuccess> {
  const { data, error } = await supabase.rpc('admin_clip_remove_participant', {
    p_participation_id: input.participation_id,
    p_reason: input.reason,
    p_pin_token: input.pin_token,
  })
  if (error) throw adminRpcError(error)
  const payload = data as AdminClipRemoveParticipantSuccess | { ok: false; error: string } | null
  if (!payload?.ok) throw adminRpcError(payload?.error)
  return payload
}

/**
 * Close a campaign (Phase 8). PIN-gated and irreversible - it lapses undecided
 * clips, completes active participations, unlocks every remaining locked
 * reward and writes one `campaign.clip.close` audit row.
 *
 * The RPC answers a draft with the shared `invalid_status` code, which the
 * shared error map words for the review queue; here it is remapped to
 * `close_not_allowed` so the drawer says "nothing to close" rather than
 * "already decided". The already-closed arm is a success (`ok:true`) and
 * nothing is written on it.
 */
export async function adminCloseClipCampaign(input: {
  campaign_id: string
  pin_token: string | null
}): Promise<AdminClipCloseSuccess> {
  const { data, error } = await supabase.rpc('admin_clip_close_campaign', {
    p_campaign_id: input.campaign_id,
    p_pin_token: input.pin_token,
  })
  if (error) throw adminRpcError(error)
  const payload = data as AdminClipCloseResult | null
  if (!payload?.ok) {
    throw adminRpcError(payload?.error === 'invalid_status' ? 'close_not_allowed' : payload?.error)
  }
  return payload
}

// ---------------------------------------------------------------------------
// Phase 5: the review queue
//
// The queue RPC is the first clipping read that is genuinely paged and filtered
// server-side, so unlike admin_clip_list_campaigns (which returns every campaign
// in one bounded set and is filtered here) the search, filters and paging are
// pushed down. Its envelope is `{ok, data, count, stats}`, which this layer
// normalises into the shared `Paged<T>` plus the summary tiles.
// ---------------------------------------------------------------------------

/** Filters accepted by the queue. Blank/`all` strings become SQL NULL. */
export interface AdminClipQueueInput {
  campaign_id?: string | null
  status?: string | null
  platform?: string | null
  checklist_outcome?: string | null
  /** 'me' = held by me, 'claimed' = held by anyone, 'unclaimed' = free. */
  claimed?: string | null
  search?: string | null
  page?: number
  pageSize?: number
}

export interface AdminClipQueuePage {
  rows: AdminClipRow[]
  /** Total rows matching the filters, so Pagination can render page count. */
  total: number
  stats: AdminClipQueueStats
}

/** `'all'` is the UI's "no filter" sentinel and must reach the RPC as NULL. */
function blankToNull(value: string | null | undefined): string | null {
  const trimmed = value?.trim()
  return !trimmed || trimmed === 'all' ? null : trimmed
}

export async function fetchAdminClipQueue(input: AdminClipQueueInput = {}): Promise<AdminClipQueuePage> {
  const page = Math.max(input.page ?? 0, 0)
  const pageSize = Math.min(Math.max(input.pageSize ?? PAGE_SIZE, 1), 100)

  const { data, error } = await supabase.rpc('admin_clip_list_clips', {
    p_campaign_id: input.campaign_id || null,
    p_status: blankToNull(input.status),
    p_platform: blankToNull(input.platform),
    p_checklist_outcome: blankToNull(input.checklist_outcome),
    p_claimed: blankToNull(input.claimed),
    p_search: blankToNull(input.search),
    p_limit: pageSize,
    p_offset: page * pageSize,
  })
  if (error) throw adminRpcError(error)

  const payload = data as AdminClipQueueResult | { ok: false; error: string } | null
  if (payload?.ok !== true) throw adminRpcError(payload?.error)

  // `count` is this page's row count, not the queue total. The RPC deliberately
  // does not send a filtered total (that would mean a second window over the
  // whole queue on every keystroke), so paging falls back to the page-count
  // convention shared by the other admin lists: if a full page came back there is
  // at least one more.
  const rows = payload.data ?? []
  const total = rows.length < pageSize ? page * pageSize + rows.length : (page + 1) * pageSize + 1

  return { rows, total, stats: payload.stats }
}

/**
 * One clip with its trail, or null when it does not exist.
 *
 * Resolves to null rather than throwing for `clip_not_found` so a clip deleted
 * (or one the caller may not see) renders as the drawer's empty state instead of
 * an error page - the same choice `fetchAdminClipCampaign` makes.
 */
export async function fetchAdminClip(id: string): Promise<AdminClipDetailResult | null> {
  const { data, error } = await supabase.rpc('admin_clip_get_clip', { p_clip_id: id })
  if (error) throw adminRpcError(error)
  const payload = data as AdminClipDetailResult | { ok: false; error: string } | null
  if (!payload?.ok) {
    if (payload?.error === 'clip_not_found') return null
    throw adminRpcError(payload?.error)
  }
  return payload
}

/** Shared shape of the four review writes: PIN-gated, `ok:false` becomes a throw. */
async function clipReviewWrite(
  rpc: string,
  args: Record<string, unknown>,
): Promise<AdminClipReviewWriteSuccess> {
  const { data, error } = await supabase.rpc(rpc, args)
  if (error) throw adminRpcError(error)
  const payload = data as AdminClipReviewWriteSuccess | { ok: false; error: string } | null
  if (!payload?.ok) throw adminRpcError(payload?.error)
  return payload
}

/**
 * Soft-claim a pending clip. PIN required.
 *
 * `checklist` is optional and sent with the claim so a reviewer can record what
 * they have already verified before they decide; the server derives the outcome
 * from it. Omitting it leaves any stored checklist untouched.
 */
export async function adminClaimClip(input: {
  clip_id: string
  pin_token: string | null
  checklist?: AdminClipReviewWriteInput
}): Promise<AdminClipReviewWriteSuccess> {
  return clipReviewWrite('admin_clip_claim_clip', {
    p_clip_id: input.clip_id,
    p_pin_token: input.pin_token,
    p_checklist: input.checklist ?? null,
  })
}

/**
 * Drop your own claim so another admin can pick the clip up. PIN required.
 * Refused with `already_claimed` when someone else holds it, and with
 * `invalid_status` once the clip has been decided.
 */
export async function adminReleaseClip(input: {
  clip_id: string
  pin_token: string | null
  checklist?: AdminClipReviewWriteInput
}): Promise<AdminClipReviewWriteSuccess> {
  return clipReviewWrite('admin_clip_release_clip', {
    p_clip_id: input.clip_id,
    p_pin_token: input.pin_token,
    p_checklist: input.checklist ?? null,
  })
}

/**
 * Defer a pending clip as not-yet-judgeable. PIN + a required note.
 *
 * The clip keeps `status = 'pending'` and returns to the queue; the server writes
 * the trail and audit rows. This does NOT approve and never touches money.
 */
export async function adminDeferClip(input: {
  clip_id: string
  note: string
  pin_token: string | null
  checklist?: AdminClipReviewWriteInput
}): Promise<AdminClipReviewWriteSuccess> {
  return clipReviewWrite('admin_clip_defer_clip', {
    p_clip_id: input.clip_id,
    p_note: input.note,
    p_pin_token: input.pin_token,
    p_checklist: input.checklist ?? null,
  })
}

/**
 * Reject a pending clip. PIN + one of the eleven reasons + a required note.
 *
 * This is Phase 5's only terminal decision. It releases no money: no
 * `clip_rewards` row ever existed for the clip, no ledger entry was written and
 * `budget_committed` is untouched.
 */
export async function adminRejectClip(input: {
  clip_id: string
  reason: ClipRejectionReason
  note: string
  pin_token: string | null
  checklist?: AdminClipReviewWriteInput
}): Promise<AdminClipReviewWriteSuccess> {
  return clipReviewWrite('admin_clip_reject_clip', {
    p_clip_id: input.clip_id,
    p_reason: input.reason,
    p_note: input.note,
    p_pin_token: input.pin_token,
    p_checklist: input.checklist ?? null,
  })
}

/**
 * Record the figure the admin read off the platform's own insights screen.
 *
 * PIN required, like every other review write. The count is REPLACED, never
 * incremented - the server is the last writer, so entering the same figure twice
 * is allowed and answered with `changed: false`. On a pending clip this creates
 * no money; on an APPROVED clip whose figure changed, the server re-prices the
 * locked reward with approve's formula, posts the difference as one adjustment
 * ledger row and refreshes the derived budget - the campaign's rate is read for
 * the preview but never sent back, and the reward amount is never accepted
 * from the client.
 *
 * `validation_error` is not routed through `adminRpcError` the way the other
 * codes are. The server returns those three as `{field, message}` rather than
 * raising them precisely so the sentence can be shown against the field, and
 * `adminRpcError` has no arm for an unknown bare code - it would collapse the
 * specific wording into the generic mutation failure. Every other code
 * (`clip_not_found`, `invalid_status`, `not_authorized`) keeps the shared
 * mapping.
 */
export async function adminSetClipViews(input: {
  clip_id: string
  valid_views: number
  source_note: string
  pin_token: string | null
}): Promise<AdminClipSetViewsSuccess> {
  const { data, error } = await supabase.rpc('admin_clip_set_views', {
    p_clip_id: input.clip_id,
    p_valid_views: input.valid_views,
    p_source_note: input.source_note,
    p_pin_token: input.pin_token,
  })
  if (error) throw adminRpcError(error)

  const payload = data as AdminClipSetViewsResult | null
  if (payload?.ok !== true) {
    if (payload?.error === 'validation_error' && payload.message) {
      throw adminRpcError(payload.message)
    }
    throw adminRpcError(payload?.error)
  }
  return payload
}

/**
 * Phase 7: the read-only preview of an approval (`p_dry_run => true`).
 *
 * PIN required - the dry run goes through the same function as the write, so it
 * proves the token as well as the figures. It never returns `ok:false` for a
 * business condition: the first gate that would refuse comes back as
 * `blocked_reason` alongside the amount it would pay, which is exactly what the
 * confirm dialog needs to explain a disabled Approve button while still showing
 * the money. Only `not_authorized` (and transport failure) can throw.
 *
 * The eight verification ticks go with it so `verification_ok` and
 * `blocked_reason: 'verification_incomplete'` reflect what the write would say -
 * a dialog opened from the drawer's Step 3 sees the same verdict the Confirm
 * button will get.
 */
export async function adminApproveClipDryRun(input: {
  clip_id: string
  pin_token: string | null
  verification: AdminApproveVerification
}): Promise<AdminClipApproveDryRun> {
  const { data, error } = await supabase.rpc('admin_clip_approve_clip', {
    p_clip_id: input.clip_id,
    p_pin_token: input.pin_token,
    p_verification: input.verification,
    p_checklist: null,
    p_dry_run: true,
  })
  if (error) throw adminRpcError(error)

  const payload = data as AdminClipApproveDryRun | { ok: false; error: string } | null
  if (!payload?.ok) throw adminRpcError((payload as { error?: string })?.error)
  return payload
}

/**
 * Phase 7: approve a clip and create the money for it.
 *
 * The only path in the codebase that can write a `clip_rewards` row or a
 * `clip_reward` ledger entry. The server computes the amount from the stored
 * view count and rate - the client sends none of the arithmetic - consumes the
 * campaign budget under the campaign lock, and answers with the ids, the amount
 * and the budget on both sides of it. PIN required.
 *
 * Every business refusal (`budget_exceeded`, `verification_incomplete`, the
 * status and checklist gates) arrives as `{ok:false, error}` with the figures
 * attached and is rethrown through `adminRpcError`, which words each code in
 * `CLIP_CAMPAIGN_ERROR_MESSAGES`. A retry of an approval that already landed
 * answers `already_approved: true` with the reward that exists rather than
 * writing a second one - the API surfaces that as a success, and the drawer
 * tells the admin no money moved.
 */
export async function adminApproveClip(input: {
  clip_id: string
  pin_token: string | null
  verification: AdminApproveVerification
  checklist?: AdminClipReviewWriteInput
}): Promise<AdminClipApproveSuccess> {
  const { data, error } = await supabase.rpc('admin_clip_approve_clip', {
    p_clip_id: input.clip_id,
    p_pin_token: input.pin_token,
    p_verification: input.verification,
    p_checklist: input.checklist ?? null,
    p_dry_run: false,
  })
  if (error) throw adminRpcError(error)

  const payload = data as AdminClipApproveSuccess | AdminClipApproveError | null
  if (!payload?.ok) throw adminRpcError((payload as AdminClipApproveError)?.error)
  return payload
}
export interface CreateSupportTicketInput {
  category_id?: string | null
  subject: string
  description: string
  related_order_id?: string | null
  related_transaction_id?: string | null
}

export interface SendSupportMessageInput {
  ticket_id: string
  body: string
  message_type?: 'public' | 'internal_note'
  client_message_id?: string | null
}

export interface AdminSupportTicketFilters {
  status?: SupportTicketStatus
  priority?: SupportPriority
  assigned_agent_id?: string
  search?: string
  limit?: number
  offset?: number
}

export interface AdminSupportTicketUpdate {
  status?: SupportTicketStatus
  priority?: SupportPriority
  assigned_agent_id?: string | null
  category_id?: string | null
}

export interface AdminSupportCategoryInput {
  name: string
  description?: string | null
  icon?: string | null
  is_active?: boolean
  display_order?: number
}

export interface AdminSupportMacroInput {
  name: string
  content: string
  category?: string | null
  is_active?: boolean
  display_order?: number
}

export interface AdminSupportFaqInput {
  question: string
  answer: string
  category?: string | null
  is_published?: boolean
  display_order?: number
}

export async function adminFetchSupportTickets(
  filters?: AdminSupportTicketFilters,
): Promise<{ data: SupportTicket[]; count: number }> {
  let query = supabase
    .from('support_tickets')
    .select('*, support_categories(name, icon)', { count: 'exact' })
    .is('deleted_at', null)
    .order('last_message_at', { ascending: false })
    .order('created_at', { ascending: false })

  if (filters?.status) query = query.eq('status', filters.status)
  if (filters?.priority) query = query.eq('priority', filters.priority)
  if (filters?.assigned_agent_id) {
    if (filters.assigned_agent_id === 'unassigned') query = query.is('assigned_agent_id', null)
    else query = query.eq('assigned_agent_id', filters.assigned_agent_id)
  }
  if (filters?.search) {
    query = query.or(`subject.ilike.%${filters.search}%,ticket_number.ilike.%${filters.search}%`)
  }
  if (filters?.limit) query = query.limit(filters.limit)
  if (filters?.offset) query = query.range(filters.offset, filters.offset + (filters.limit ?? 20) - 1)

  const { data, error, count } = await query
  if (error) throw error
  return { data: (data ?? []) as SupportTicket[], count: count ?? 0 }
}

export async function adminFetchSupportTicket(id: string): Promise<SupportTicket> {
  const { data, error } = await supabase
    .from('support_tickets')
    .select('*, support_categories(*), profiles:creator_id(id, name, username, email, avatar_url)')
    .eq('id', id)
    .single()
  if (error) throw error
  return data as SupportTicket
}

export async function adminFetchSupportMessages(ticketId: string): Promise<SupportMessage[]> {
  const { data, error } = await supabase
    .from('support_messages')
    .select('*, sender:sender_id(id, name, username, avatar_url)')
    .eq('ticket_id', ticketId)
    .is('deleted_at', null)
    .order('created_at', { ascending: true })
  if (error) throw error
  return (data ?? []) as SupportMessage[]
}

export async function adminSendSupportMessage(input: SendSupportMessageInput): Promise<SupportMessage> {
  const { data, error } = await supabase
    .from('support_messages')
    .insert({
      ticket_id: input.ticket_id,
      body: input.body,
      message_type: input.message_type || 'public',
      client_message_id: input.client_message_id,
      sender_id: (await supabase.auth.getUser()).data.user?.id,
      sender_role: 'admin',
    })
    .select('*')
    .single()
  if (error) throw error
  return data as SupportMessage
}

export async function adminUpdateSupportTicket(
  id: string,
  updates: AdminSupportTicketUpdate,
): Promise<SupportTicket> {
  const { data, error } = await supabase
    .from('support_tickets')
    .update(updates)
    .eq('id', id)
    .select('*')
    .single()
  if (error) throw error
  return data as SupportTicket
}

export async function adminFetchSupportCategories(): Promise<SupportCategory[]> {
  const { data, error } = await supabase
    .from('support_categories')
    .select('*')
    .order('display_order')
  if (error) throw error
  return (data ?? []) as SupportCategory[]
}

export async function adminCreateSupportCategory(input: AdminSupportCategoryInput): Promise<SupportCategory> {
  const { data, error } = await supabase
    .from('support_categories')
    .insert(input)
    .select('*')
    .single()
  if (error) throw error
  return data as SupportCategory
}

export async function adminUpdateSupportCategory(
  id: string,
  updates: Partial<AdminSupportCategoryInput>,
): Promise<SupportCategory> {
  const { data, error } = await supabase
    .from('support_categories')
    .update(updates)
    .eq('id', id)
    .select('*')
    .single()
  if (error) throw error
  return data as SupportCategory
}

export async function adminFetchSupportMacros(): Promise<SupportMacro[]> {
  const { data, error } = await supabase
    .from('support_macros')
    .select('*')
    .eq('is_active', true)
    .order('display_order')
  if (error) throw error
  return (data ?? []) as SupportMacro[]
}

export async function adminFetchAllSupportMacros(): Promise<SupportMacro[]> {
  const { data, error } = await supabase.from('support_macros').select('*').order('display_order')
  if (error) throw error
  return asSupportArray<SupportMacro>(data)
}

export async function adminUpdateSupportMacro(
  id: string,
  updates: Partial<AdminSupportMacroInput>,
): Promise<SupportMacro> {
  const { data, error } = await supabase
    .from('support_macros')
    .update(updates)
    .eq('id', id)
    .select('*')
    .single()
  if (error) throw error
  return data as SupportMacro
}

export interface AdminSupportQuestionInput {
  category_id: string
  question: string
  suggested_subject?: string | null
  suggested_message?: string | null
  is_active?: boolean
  display_order?: number
}

export async function adminFetchSupportQuestions(categoryId?: string): Promise<SupportSuggestedQuestion[]> {
  let query = supabase.from('support_suggested_questions').select('*').order('display_order')
  if (categoryId) query = query.eq('category_id', categoryId)
  const { data, error } = await query
  if (error) throw error
  return asSupportArray<SupportSuggestedQuestion>(data)
}

export async function adminCreateSupportQuestion(
  input: AdminSupportQuestionInput,
): Promise<SupportSuggestedQuestion> {
  const { data, error } = await supabase
    .from('support_suggested_questions')
    .insert(input)
    .select('*')
    .single()
  if (error) throw error
  return data as SupportSuggestedQuestion
}

export async function adminUpdateSupportQuestion(
  id: string,
  updates: Partial<AdminSupportQuestionInput>,
): Promise<SupportSuggestedQuestion> {
  const { data, error } = await supabase
    .from('support_suggested_questions')
    .update(updates)
    .eq('id', id)
    .select('*')
    .single()
  if (error) throw error
  return data as SupportSuggestedQuestion
}

export async function adminCreateSupportMacro(input: AdminSupportMacroInput): Promise<SupportMacro> {
  const { data, error } = await supabase
    .from('support_macros')
    .insert(input)
    .select('*')
    .single()
  if (error) throw error
  return data as SupportMacro
}

export async function adminFetchSupportFaq(): Promise<SupportFaqArticle[]> {
  const { data, error } = await supabase
    .from('support_faq_articles')
    .select('*')
    .order('display_order')
  if (error) throw error
  return (data ?? []) as SupportFaqArticle[]
}

export async function adminCreateSupportFaq(input: AdminSupportFaqInput): Promise<SupportFaqArticle> {
  const { data, error } = await supabase
    .from('support_faq_articles')
    .insert(input)
    .select('*')
    .single()
  if (error) throw error
  return data as SupportFaqArticle
}

export async function adminUpdateSupportFaq(
  id: string,
  updates: Partial<AdminSupportFaqInput>,
): Promise<SupportFaqArticle> {
  const { data, error } = await supabase
    .from('support_faq_articles')
    .update(updates)
    .eq('id', id)
    .select('*')
    .single()
  if (error) throw error
  return data as SupportFaqArticle
}

/** PostgREST list responses are arrays, but a misbehaving mock or proxy can
 *  hand back a single object — normalise so a shape surprise can never crash
 *  a render (`.map is not a function`). */
function asSupportArray<T>(data: unknown): T[] {
  return Array.isArray(data) ? (data as T[]) : []
}

export async function adminFetchSupportTicketEvents(ticketId: string): Promise<SupportTicketEvent[]> {
  const { data, error } = await supabase
    .from('support_ticket_events')
    .select('*')
    .eq('ticket_id', ticketId)
    .order('created_at', { ascending: true })
  if (error) throw error
  return asSupportArray<SupportTicketEvent>(data)
}

export interface SupportAgent {
  id: string
  name: string | null
  username: string | null
  email: string | null
}

export async function adminFetchSupportAgents(): Promise<SupportAgent[]> {
  const { data, error } = await supabase
    .from('profiles')
    .select('id, name, username, email')
    .eq('role', 'admin')
    .eq('is_suspended', false)
    .order('username')
  if (error) throw error
  return asSupportArray<SupportAgent>(data)
}

export async function adminFetchSupportStats(): Promise<Record<string, number>> {
  const statuses: SupportTicketStatus[] = [
    'new',
    'open',
    'in_progress',
    'waiting_for_support',
    'waiting_for_creator',
    'resolved',
    'closed',
  ]
  const entries = await Promise.all(
    statuses.map(async (status) => {
      const { count, error } = await supabase
        .from('support_tickets')
        .select('id', { count: 'exact', head: true })
        .eq('status', status)
        .is('deleted_at', null)
      if (error) throw error
      return [status, count ?? 0] as const
    }),
  )
  return Object.fromEntries(entries)
}

export async function adminDeleteSupportTicket(id: string, spam = false): Promise<SupportTicket> {
  const { data, error } = await supabase
    .from('support_tickets')
    .update({ deleted_at: new Date().toISOString(), is_spam: spam })
    .eq('id', id)
    .select('*')
    .single()
  if (error) throw error
  return data as SupportTicket
}

export async function adminRestoreSupportTicket(id: string): Promise<SupportTicket> {
  const { data, error } = await supabase
    .from('support_tickets')
    .update({ deleted_at: null, is_spam: false })
    .eq('id', id)
    .select('*')
    .single()
  if (error) throw error
  return data as SupportTicket
}

export async function adminFetchSupportAttachments(ticketId: string): Promise<SupportAttachment[]> {
  const { data, error } = await supabase
    .from('support_attachments')
    .select('*')
    .eq('ticket_id', ticketId)
    .is('deleted_at', null)
    .order('created_at', { ascending: true })
  if (error) throw error
  return asSupportArray<SupportAttachment>(data)
}

export async function adminSupportAttachmentSignedUrl(storagePath: string): Promise<string> {
  const { data, error } = await supabase.storage
    .from(STORAGE_BUCKETS.supportAttachments)
    .createSignedUrl(storagePath, 3600)
  if (error) throw error
  return data.signedUrl
}

export async function adminUploadSupportAttachment(input: {
  file: File
  ticket_id: string
  message_id?: string | null
}): Promise<SupportAttachment> {
  const user = (await supabase.auth.getUser()).data.user
  if (!user) throw new Error('Not signed in')
  const safe = (input.file.name.split('/').pop()?.split('\\').pop() ?? 'file').replace(
    /[^a-zA-Z0-9._-]+/g,
    '-',
  ).slice(0, 120) || 'file'
  const path = `${user.id}/${input.ticket_id}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${safe}`
  const { error: uploadError } = await supabase.storage
    .from(STORAGE_BUCKETS.supportAttachments)
    .upload(path, input.file, { upsert: false, contentType: input.file.type })
  if (uploadError) throw uploadError
  const { data, error } = await supabase
    .from('support_attachments')
    .insert({
      ticket_id: input.ticket_id,
      message_id: input.message_id ?? null,
      uploaded_by: user.id,
      storage_path: path,
      original_filename: input.file.name.slice(0, 200),
      mime_type: input.file.type,
      file_size: input.file.size,
    })
    .select('*')
    .single()
  if (error) {
    await supabase.storage.from(STORAGE_BUCKETS.supportAttachments).remove([path]).catch(() => {})
    throw error
  }
  return data as SupportAttachment
}

export async function adminFetchSupportSettings(): Promise<SupportSettings> {
  const { data, error } = await supabase.from('support_settings').select('*').single()
  if (error) throw error
  return data as SupportSettings
}

export async function adminUpdateSupportSettings(
  updates: Partial<Omit<SupportSettings, 'id' | 'created_at' | 'updated_at'>>,
): Promise<SupportSettings> {
  const { data, error } = await supabase.from('support_settings').update(updates).eq('id', 1).select('*').single()
  if (error) throw error
  return data as SupportSettings
}


