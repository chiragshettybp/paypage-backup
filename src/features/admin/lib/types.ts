import type {
  AutoDMRequestStatus,
  BalanceSummary,
  ClipCampaignStatus,
  ClipChecklist,
  ClipChecklistItem,
  ClipChecklistOutcome,
  ClipChecklistValue,
  ClipParticipationStatus,
  ClipPlatform,
  ClipRejectionReason,
  ClipReviewAction,
  ClipStatus,
  PricingType,
  Role,
  StoreJson,
  Withdrawal,
} from '../../../lib/types'

export type { Paged } from '../../../lib/types'

/**
 * Re-exported so feature code under `admin/clips` can reach the shared clipping
 * vocabulary through the admin module's own barrel, the same way it already
 * reaches `AdminClipRow` and friends.
 */
export type {
  ClipChecklist,
  ClipChecklistItem,
  ClipChecklistOutcome,
  ClipChecklistValue,
  ClipParticipationStatus,
  ClipPlatform,
  ClipRejectionReason,
  ClipReviewAction,
  ClipStatus,
}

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
  creator_name: string | null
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

/** Phase 11 queue-row + detail write results (admin_review/complete_withdrawal). */
export type WithdrawalStatusFilter = 'all' | 'pending' | 'approved' | 'rejected' | 'completed'

export type WithdrawalWriteErrorCode =
  | 'pin_required'
  | 'withdrawal_not_found'
  | 'invalid_reference'
  | 'invalid_state'
  | 'reference_mismatch'
  | 'reason_required'
  | 'not_authorized'

export interface WithdrawalWriteResult extends ReviewWithdrawalResult {
  error?: WithdrawalWriteErrorCode
}

/** One immutable audit event pinned to a withdrawal (admin.withdrawal.*). */
export interface AdminWithdrawalAuditRow {
  id: string
  action: string
  actor_id: string
  actor_username: string | null
  actor_name: string | null
  details: AdminAuditDetails
  created_at: string
}

export interface AdminWithdrawalDetail {
  withdrawal: {
    id: string
    creator_id: string
    amount: number
    status: Exclude<WithdrawalStatusFilter, 'all'>
    reference_id: string | null
    failure_reason: string | null
    account_holder_name: string | null
    account_number: string | null
    ifsc_code: string | null
    reviewed_by: string | null
    reviewed_at: string | null
    created_at: string
    updated_at: string
    completed_at: string | null
  }
  creator: {
    id: string
    name: string | null
    username: string | null
    email: string | null
    balance: number
    pending_debits: number
  }
  ledger_entries: AdminTraceLedgerEntry[]
  ledger_summary: {
    debit: number
    reversal: number
    net: number
  }
  audit: AdminWithdrawalAuditRow[]
}

export type AdminPinErrorCode =
  | 'invalid_pin_format'
  | 'invalid_pin'
  | 'pin_not_set'
  | 'pin_required'
  | 'pin_reused'
  | 'rate_limited'
  | 'not_authorized'

export type CreatorStatusFilter = 'all' | 'active' | 'suspended'

export interface AdminCreator {
  id: string
  username: string | null
  name: string
  email: string
  role: Role
  is_suspended: boolean
  storefront_visible: boolean
  avatar_url: string | null
  created_at: string
  updated_at: string
  balance: number
  orders_count: number
  gtv: number
  total_count: number
}

export interface AdminCreatorDetailProfile {
  id: string
  email: string
  name: string
  username: string | null
  avatar_url: string | null
  bio: string
  social_links: StoreJson
  role: Role
  is_suspended: boolean
  storefront_visible: boolean
  created_at: string
  updated_at: string
}

export interface AdminCreatorCounts {
  orders_count: number
  gtv: number
  products_count: number
  sessions_count: number
  bookings_count: number
  withdrawals_count: number
  pending_withdrawals_count: number
}

export interface AdminCreatorStorefront {
  is_published: boolean
  published_at: string | null
  updated_at: string | null
  config?: Record<string, unknown>
}

export interface AdminCreatorDetail {
  profile: AdminCreatorDetailProfile
  balance: BalanceSummary
  /** Clip rewards still locked — already inside `balance`, shown as the
   *  of-which-locked figure. Top-level in the admin_creator payload. */
  locked_clips: number
  counts: AdminCreatorCounts
  storefront: AdminCreatorStorefront
}

export interface AdminAuditDetails {
  before?: Record<string, unknown>
  after?: Record<string, unknown>
  [key: string]: unknown
}

export interface AdminCreatorAuditRow {
  id: string
  action: string
  entity_type: string
  entity_id: string
  actor_id: string
  actor_username: string | null
  details: AdminAuditDetails
  created_at: string
  total_count: number
}

export interface CreatorWriteResult {
  ok: boolean
  is_suspended?: boolean
  role?: Role
  storefront_visible?: boolean
  unchanged?: boolean
  error?: string
}

export type ProductStatusFilter = 'all' | 'draft' | 'published' | 'archived'
export type SessionStatusFilter = 'all' | 'active' | 'inactive' | 'archived'

export interface AdminProduct {
  id: string
  title: string
  description: string
  price: number
  pricing_type: PricingType
  minimum_price: number | null
  suggested_price: number | null
  status: ProductStatusFilter
  is_featured: boolean
  is_bestseller: boolean
  thumbnail_url: string | null
  file_path: string | null
  creator_id: string
  creator_username: string | null
  creator_name: string | null
  created_at: string
  updated_at: string
  orders_count: number
  paid_units: number
  paid_gross: number
  total_count: number
}

export interface AdminCatalogueCreator {
  id: string
  username: string | null
  name: string | null
  email: string
  is_suspended: boolean
  storefront_visible: boolean
}

export interface AdminProductSales {
  orders_count: number
  paid_units: number
  paid_gross: number
  commission: number
  transaction_fees: number
  net: number
}

export interface AdminProductDetail {
  product: {
    id: string
    title: string
    description: string
    price: number
    pricing_type: PricingType
    minimum_price: number | null
    suggested_price: number | null
    status: ProductStatusFilter
    is_featured: boolean
    is_bestseller: boolean
    thumbnail_url: string | null
    file_path: string | null
    created_at: string
    updated_at: string
  }
  creator: AdminCatalogueCreator
  sales: AdminProductSales
  access_count: number
}

export interface AdminSession {
  id: string
  title: string
  description: string
  duration_minutes: number
  price: number
  pricing_type: PricingType
  minimum_price: number | null
  suggested_price: number | null
  status: SessionStatusFilter
  is_featured: boolean
  is_bestseller: boolean
  creator_id: string
  creator_username: string | null
  creator_name: string | null
  created_at: string
  updated_at: string
  slots_total: number
  slots_available: number
  slots_booked: number
  bookings_count: number
  confirmed_gross: number
  total_count: number
}

export interface AdminSessionOccupancy {
  available: number
  reserved: number
  booked: number
  cancelled: number
  total: number
}

export interface AdminSessionBookings {
  count: number
  confirmed_count: number
  confirmed_gross: number
  commission: number
  transaction_fees: number
  net: number
}

export interface AdminSessionDetail {
  session: {
    id: string
    title: string
    description: string
    duration_minutes: number
    price: number
    pricing_type: PricingType
    minimum_price: number | null
    suggested_price: number | null
    status: SessionStatusFilter
    is_featured: boolean
    is_bestseller: boolean
    created_at: string
    updated_at: string
  }
  creator: AdminCatalogueCreator
  occupancy: AdminSessionOccupancy
  bookings: AdminSessionBookings
}

export interface CatalogueWriteResult {
  ok: boolean
  status?: string
  is_featured?: boolean
  is_bestseller?: boolean
  unchanged?: boolean
  error?: string
}

// ---------------------------------------------------------------------------
// Commerce (Phase 8): Orders & Bookings
// ---------------------------------------------------------------------------
export type OrderStatusFilter = 'all' | 'pending' | 'paid' | 'failed' | 'refunded'
export type PaymentStatusFilter = 'all' | 'created' | 'pending' | 'authorized' | 'captured' | 'failed' | 'refunded'
export type BookingStatusFilter = 'all' | 'pending' | 'confirmed' | 'completed' | 'cancelled' | 'failed'
export type BookingScopeFilter = 'all' | 'upcoming' | 'past'
export type SlotFlagFilter = 'all' | 'slot_unavailable' | 'normal'

/** Money snapshot frozen at purchase time — never recomputed, only verified. */
export interface AdminFeeSnapshot {
  gross_amount: number
  commission_rate: number | null
  commission_amount: number | null
  transaction_fee_rate: number | null
  transaction_fee_amount: number | null
  creator_net_amount: number | null
  fee_config_version: number
  /** Pricing snapshot, also frozen at purchase time. */
  pricing_type: PricingType
  priced_fixed_amount: number | null
  priced_minimum_amount: number | null
  priced_suggested_amount: number | null
  customer_selected_amount: number | null
  is_free: boolean
}

export interface AdminOrderRow extends AdminFeeSnapshot {
  id: string
  product_id: string | null
  item_title: string | null
  seller_creator_id: string
  seller_username: string | null
  seller_name: string | null
  buyer_creator_id: string | null
  buyer_name: string
  buyer_email: string
  status: OrderStatusFilter
  payment_id: string | null
  payment_status: PaymentStatusFilter | null
  created_at: string
  updated_at: string
  total_count: number
}

export interface AdminBookingRow extends AdminFeeSnapshot {
  id: string
  session_id: string | null
  slot_id: string | null
  session_title: string | null
  duration_minutes: number | null
  slot_start_time: string | null
  slot_end_time: string | null
  seller_creator_id: string
  seller_username: string | null
  seller_name: string | null
  buyer_creator_id: string | null
  buyer_name: string
  buyer_email: string
  status: BookingStatusFilter
  payment_id: string | null
  payment_status: PaymentStatusFilter | null
  slot_unavailable: boolean
  created_at: string
  updated_at: string
  total_count: number
}

export interface AdminOrderCohort {
  buyer_email: string
  buyer_name: string
  orders_count: number
  paid_orders_count: number
  refunded_count: number
  gross_total: number
  first_order_at: string
  last_order_at: string
  total_count: number
}

/** Immutable payment rows used to render trace chains. */
export interface AdminTracePayment {
  id: string
  razorpay_order_id: string | null
  razorpay_payment_id: string | null
  amount: number
  currency: string
  status: PaymentStatusFilter
  verified_at: string | null
  created_at: string
  updated_at: string
}

/** Immutable, append-only ledger entries — the financial source of truth. */
export interface AdminTraceLedgerEntry {
  id: string
  type: 'sale' | 'withdrawal' | 'withdrawal_reversal' | 'adjustment'
  amount: number
  balance_before: number
  balance_after: number
  created_at: string
}

/** Seller withdrawal reservation hop (pooled funds, created at/after the sale credit). */
export interface AdminTraceWithdrawal {
  id: string
  amount: number
  status: string
  reference_id: string | null
  created_at: string
  completed_at: string | null
}

export interface AdminIdentityRef {
  id: string | null
  username: string | null
  name: string
  email: string
}

export interface AdminItemRef {
  product_id: string | null
  title: string | null
  price: number | null
  status: string | null
  thumbnail_url: string | null
}

export interface AdminProductAccessRef {
  id: string
  product_id: string | null
  buyer_email: string
  file_path: string | null
  created_at: string
}

export interface AdminOrderDetail {
  order: {
    id: string
    product_id: string | null
    seller_creator_id: string
    buyer_creator_id: string | null
    buyer_name: string
    buyer_email: string
    gross_amount: number
    commission_rate: number | null
    commission_amount: number
    transaction_fee_rate: number | null
    transaction_fee_amount: number
    creator_net_amount: number
    fee_config_version: number
    /** Pricing snapshot frozen at purchase. */
    pricing_type: PricingType
    priced_fixed_amount: number | null
    priced_minimum_amount: number | null
    priced_suggested_amount: number | null
    customer_selected_amount: number | null
    is_free: boolean
    status: OrderStatusFilter
    created_at: string
    updated_at: string
  }
  item: AdminItemRef | null
  seller: AdminIdentityRef
  buyer: AdminIdentityRef
  payments: AdminTracePayment[]
  ledger_entries: AdminTraceLedgerEntry[]
  withdrawals: AdminTraceWithdrawal[]
  product_access: AdminProductAccessRef | null
}

export interface AdminSessionRef {
  id: string | null
  title: string | null
  duration_minutes: number | null
  price: number | null
  status: string | null
}

export interface AdminSlotRef {
  id: string | null
  start_time: string | null
  end_time: string | null
  status: string | null
}

export interface AdminBookingDetail {
  booking: {
    id: string
    session_id: string | null
    slot_id: string | null
    seller_creator_id: string
    buyer_creator_id: string | null
    buyer_name: string
    buyer_email: string
    gross_amount: number
    commission_rate: number | null
    commission_amount: number
    transaction_fee_rate: number | null
    transaction_fee_amount: number
    creator_net_amount: number
    fee_config_version: number
    /** Pricing snapshot frozen at purchase. */
    pricing_type: PricingType
    priced_fixed_amount: number | null
    priced_minimum_amount: number | null
    priced_suggested_amount: number | null
    customer_selected_amount: number | null
    is_free: boolean
    meeting_link: string | null
    cancel_reason: string | null
    cancelled_at: string | null
    completion_notes: string | null
    status: BookingStatusFilter
    created_at: string
    updated_at: string
  }
  session: AdminSessionRef | null
  slot: AdminSlotRef | null
  seller: AdminIdentityRef
  buyer: AdminIdentityRef
  payments: AdminTracePayment[]
  ledger_entries: AdminTraceLedgerEntry[]
  withdrawals: AdminTraceWithdrawal[]
  meeting_link: string | null
  flags: {
    paid: boolean
    slot_unavailable: boolean
    refund_required: boolean
  }
}

export interface BookingWriteResult {
  ok: boolean
  status?: string
  unchanged?: boolean
  refund_required?: boolean
  payment_id?: string | null
  error?: string
}

export type PaymentReferenceType = 'order' | 'booking'

/** Payment ledger row (READ list) — no buyer PII by design. */
export interface AdminPaymentRow {
  id: string
  reference_type: PaymentReferenceType
  reference_id: string
  item_title: string | null
  seller_creator_id: string
  seller_username: string | null
  seller_name: string | null
  amount: number
  currency: string
  status: Exclude<PaymentStatusFilter, 'all'>
  razorpay_order_id: string | null
  razorpay_payment_id: string | null
  verified_at: string | null
  refund_flag: boolean
  slot_unavailable: boolean
  aged: boolean
  created_at: string
  updated_at: string
  total_count: number
}

/** Deduplicated webhook event row rendered structured (never raw payloads). */
export interface AdminPaymentEvent {
  id: string
  event_type: string
  created_at: string
}

/** Linked order/booking summary shown on the payment detail page. */
export interface AdminPaymentReference {
  reference_type: PaymentReferenceType
  reference_id: string
  item_title: string | null
  status: string
  buyer_name: string
  buyer_email: string
  gross_amount: number
  commission_amount: number
  transaction_fee_amount: number
  creator_net_amount: number
  scheduled_at?: string | null
  created_at: string
}

export interface AdminPaymentDetail {
  payment: {
    id: string
    reference_type: PaymentReferenceType
    reference_id: string
    seller_creator_id: string
    razorpay_order_id: string | null
    razorpay_payment_id: string | null
    amount: number
    currency: string
    status: Exclude<PaymentStatusFilter, 'all'>
    verified_at: string | null
    created_at: string
    updated_at: string
  }
  reference: AdminPaymentReference | null
  seller: AdminIdentityRef
  events: AdminPaymentEvent[]
  ledger_entries: AdminTraceLedgerEntry[]
  withdrawals: AdminTraceWithdrawal[]
  flags: {
    sale_credited: boolean
    sale_net_amount: number
    refund_flag: boolean
    slot_unavailable: boolean
    aged: boolean
  }
}

export interface PaymentWriteResult {
  ok: boolean
  status?: string
  unchanged?: boolean
  already_captured?: boolean
  slot_unavailable?: boolean
  creator_net_amount?: number | string | null
  reversal_amount?: number
  reference_type?: PaymentReferenceType
  reference_id?: string
  error?: string
}

// ---------------------------------------------------------------------------
// Finance (Phase 10): Transactions & Ledger, Balances, Adjustments
// ---------------------------------------------------------------------------
export type LedgerType = 'sale' | 'withdrawal' | 'withdrawal_reversal' | 'adjustment' | 'clip_reward'
export type LedgerReferenceType = 'order' | 'booking' | 'withdrawal' | 'clip_reward'

/** A single immutable ledger feed row (admin_transactions list entry). */
export interface AdminTransactionRow {
  id: string
  type: LedgerType
  amount: number
  reference_type: LedgerReferenceType | null
  reference_id: string | null
  balance_before: number
  balance_after: number
  created_at: string
  creator_id: string
  creator_username: string | null
  creator_name: string | null
  item_title: string | null
  manual_reference: string | null
  total_count: number
}

/** Derived platform totals over the exact ledger feed filter set. */
export interface AdminTransactionsTotalsJson {
  net: number
  credits: number
  debits: number
  count: number
}

export type BalanceSortFilter = 'balance' | 'pending' | 'name'

/** A single per-creator balance sheet row (admin_balances entry).
 *  `locked_clips` is display only: that money is already inside
 *  `current_balance` from credit time and is what Phase 8 unwinds. */
export interface AdminBalanceRow {
  creator_id: string
  creator_username: string | null
  creator_name: string | null
  creator_email: string
  current_balance: number
  pending_debits: number
  locked_clips: number
  last_activity: string | null
  invariant_ok: boolean
  total_count: number
}

/** Platform balance roll-up (admin_balances_totals). */
export interface AdminBalancesTotalsJson {
  total_balance: number
  total_pending_debits: number
  creators_with_activity: number
  invariant_violations: number
}

export type AdjustmentErrorCode =
  | 'pin_required'
  | 'reason_required'
  | 'reason_too_short'
  | 'amount_zero'
  | 'amount_out_of_range'
  | 'creator_not_found'
  | 'not_authorized'

/** The FIN-class signed manual adjustment write (admin_add_adjustment). */
export interface AdjustmentWriteResult {
  ok: boolean
  creator_id?: string
  amount?: number
  balance_before?: number
  balance_after?: number
  ledger_entry_id?: string
  error?: AdjustmentErrorCode
}

// ---------------------------------------------------------------------------
// Reconciliation (Phase 12): findings, sweep & resolution
// ---------------------------------------------------------------------------
export type ReconciliationStatusFilter = 'all' | 'open' | 'resolved'

export const RECONCILIATION_KINDS = [
  'ledger_invariant',
  'capture_coverage',
  'order_symmetry',
  'withdrawal_debits',
  'fee_snapshot',
  'dangling_identifier',
  'revenue_crosscheck',
  'orphan_payments',
  'clip_missing_ledger',
  'clip_orphan_ledger',
  'clip_reward_amount_mismatch',
  'clip_budget_mismatch',
  'clip_locked_after_close',
] as const
export type ReconciliationKind = (typeof RECONCILIATION_KINDS)[number]

export type ReconciliationSeverity = 'critical' | 'high' | 'medium' | 'low'

export type ReconciliationEntityType =
  | 'creator'
  | 'product'
  | 'session'
  | 'order'
  | 'booking'
  | 'payment'
  | 'withdrawal'
  | 'clip_campaign'
  | 'clip_reward'
  | 'platform'

/** One immutable reconciliation finding row (server-shaped). */
export interface ReconciliationFindingRow {
  id: string
  kind: ReconciliationKind
  severity: ReconciliationSeverity
  entity_type: ReconciliationEntityType
  entity_id: string
  entity_label: string | null
  details: Record<string, unknown>
  created_at: string
  resolved_at: string | null
  resolved_by: string | null
  resolution: string | null
  /** The read-path RPC echoes these on every row; sweep findings omit them. */
  total_count?: number
  summary?: ReconciliationSummary | null
}

export interface ReconciliationLastRun {
  sweep_id: string
  ran_at: string
  duration_ms: number
  findings_found: number
}

/** Operational health pane counts surfaced on the first page. */
export interface ReconciliationHealth {
  aged_payments: number
  orphan_slot_unavailable: number
  approved_stale_withdrawals: number
  webhook_failures: number
}

export interface ReconciliationSummary {
  open_total: number
  resolved_total: number
  open_by_kind: Record<string, number>
  open_by_severity: Record<string, number>
  last_run: ReconciliationLastRun | null
  health: ReconciliationHealth
}

export interface ReconciliationFindingsList {
  rows: ReconciliationFindingRow[]
  total: number
  summary: ReconciliationSummary | null
}

/** OP write result (admin_run_reconciliation). */
export interface ReconciliationSweepResult {
  ok: boolean
  sweep: ReconciliationLastRun
  from_since: string
  found: number
  open_total: number
  resolved_total: number
  summary: {
    open_total: number
    resolved_total: number
    open_by_kind: Record<string, number>
    open_by_severity: Record<string, number>
  }
  findings: ReconciliationFindingRow[]
}

export type ReconciliationAutoAction =
  | 'manual'
  | 'payment_refund'
  | 'payment_fail'
  | 'fee_snapshot_repair'

export type ReconciliationResolveErrorCode =
  | 'pin_required'
  | 'reason_required'
  | 'reason_too_short'
  | 'finding_not_found'
  | 'finding_already_resolved'
  | 'auto_restore_failed'
  | 'not_authorized'

/** FIN write result (admin_resolve_finding). */
export interface ReconciliationResolveResult {
  ok: boolean
  finding: ReconciliationFindingRow | null
  auto_action: ReconciliationAutoAction
  action_result: Record<string, unknown> | null
  error?: ReconciliationResolveErrorCode
}

/** The editable platform settings snapshot the Settings page submits (Phase 13). */
export interface AdminSettingsDraft {
  commission_rate: number
  transaction_fee_rate: number
  minimum_withdrawal_amount: number
  admin_pin_expiry_minutes: number
  audit_retention_days: number | null
  operational_captured_age_hours: number
  operational_approved_age_days: number
  profit_margin_rate: number
  razorpay_fee_rate: number
  /** Default payout per 1,000 valid views for new clipping campaigns (Clipping
   *  Phase 1). Carried in the whole-snapshot draft so a settings save never
   *  silently reverts it; the form field itself lands in Phase 10. */
  clip_default_rate_per_1k_views: number
}

// ---------------------------------------------------------------------------
// Phase 14 — Reporting wire types (server-shaped, snake_case).
// ---------------------------------------------------------------------------

export type RevenueBucket = 'day' | 'week' | 'month'

export interface AdminRevenueRange {
  from: string
  to: string
}

export interface AdminRevenueTotals {
  gross: number
  commission: number
  transaction_fee: number
  platform_take: number
  creator_net: number
  count: number
}

export interface AdminRevenueBucketRow extends AdminRevenueTotals {
  bucket_start: string
}

export interface AdminRevenueTopRow {
  gross: number
  platform_take: number
  count: number
}

export interface AdminRevenueCreatorRow extends AdminRevenueTopRow {
  creator_username: string
  creator_name: string | null
}

export interface AdminRevenueProductRow extends AdminRevenueTopRow {
  product_title: string
}

export interface AdminRevenueSessionRow extends AdminRevenueTopRow {
  session_title: string
}

export interface AdminRevenueFeeVersionRow {
  config_version: number | null
  gross: number
  commission: number
  transaction_fee: number
  platform_take: number
  count: number
}

/** admin_revenue_summary contract. */
export interface AdminRevenueSummaryJson {
  generated_at: string
  range: AdminRevenueRange
  bucket: RevenueBucket
  totals: AdminRevenueTotals
  buckets: AdminRevenueBucketRow[]
  by_creator: AdminRevenueCreatorRow[]
  by_product: AdminRevenueProductRow[]
  by_session: AdminRevenueSessionRow[]
  fee_versions: AdminRevenueFeeVersionRow[]
}

export interface AdminProfitEstimates {
  razorpay_fee_rate: number
  actual_rows: number
  estimated_rows: number
}

export interface AdminProfitTotals {
  gross: number
  commission: number
  transaction_fee: number
  collected: number
  gateway_fee_actual: number
  gateway_fee_estimated: number
  gateway_fee_total: number
  profit: number
  count: number
}

export interface AdminProfitBucketRow extends AdminProfitTotals {
  bucket_start: string
  actual_rows: number
  estimated_rows: number
}

/** admin_profit contract. */
export interface AdminProfitJson {
  generated_at: string
  range: AdminRevenueRange
  bucket: RevenueBucket
  estimates: AdminProfitEstimates
  totals: AdminProfitTotals
  buckets: AdminProfitBucketRow[]
}

/** FIN write result (update_platform_settings). `settings` rides along on a
 *  version_conflict so the page can offer an explicit refresh from the live row. */
export type SettingsWriteErrorCode =
  | 'pin_required'
  | 'not_authorized'
  | 'version_conflict'
  | 'commission_out_of_range'
  | 'transaction_fee_out_of_range'
  | 'fee_sum_invalid'
  | 'minimum_withdrawal_out_of_range'
  | 'pin_expiry_out_of_range'
  | 'audit_retention_out_of_range'
  | 'operational_captured_age_out_of_range'
  | 'operational_approved_age_out_of_range'
  | 'profit_margin_out_of_range'
  | 'razorpay_fee_out_of_range'
  | 'clip_rate_out_of_range'
  | 'settings_not_found'

export interface SettingsWriteResult {
  ok: boolean
  error?: SettingsWriteErrorCode
  settings?: import('../../../lib/types').PlatformSettings
}

/* ============================================================================
 * Phase 15 — Global Audit Log (admin_audit viewer + admin_audit_export)
 * ========================================================================== */

/** Client filter surface: action groups drawn from live `admin.*` action emit
 *  sites (creators/themes/catalogue/commerce/payments/withdrawals/finance/
 *  settings/reconciliation/auth). Empty-string is a current-phase no-op. */
export type AuditActionGroup = 'money' | 'governance' | 'catalogue' | 'themes' | 'security'

export type AuditEntityType =
  | 'profile'
  | 'creator'
  | 'product'
  | 'session'
  | 'theme'
  | 'booking'
  | 'payment'
  | 'withdrawal'
  | 'platform_settings'
  | 'reconciliation_finding'
  | 'all'

/** One row from the global admin_audit(...) viewer (Phase 15). `details` is
 *  raw jsonb — normalize via the audit module's helpers before rendering. */
export interface AdminAuditRow {
  id: string
  action: string
  entity_type: string
  entity_id: string | null
  actor_id: string | null
  actor_username: string
  actor_name: string
  details: unknown
  created_at: string
  total_count: number
}

/** One CSV row from admin_audit_export(...) (SEC WRITE, PIN-gated). `details`
 *  arrives flattened to a CSV-safe string server-side. */
export interface AdminAuditExportRow {
  created_at: string
  actor_id: string | null
  actor_username: string
  actor_name: string
  action: string
  entity_type: string
  entity_id: string | null
  details: string
}

// ---------------------------------------------------------------------------
// AutoDM access requests
// ---------------------------------------------------------------------------

export type AutoDMRequestStatusFilter = 'all' | 'pending' | 'approved' | 'rejected'

/** One row of the admin AutoDM review queue (admin_autodm_requests). */
export interface AdminAutoDMRequest {
  id: string
  creator_id: string
  creator_username: string | null
  creator_name: string | null
  creator_email: string | null
  instagram_handle: string
  note: string | null
  status: AutoDMRequestStatus
  admin_note: string | null
  reviewer_username: string | null
  reviewed_at: string | null
  created_at: string
  /** The creator's attempt number, newest = 1. Derived server-side. */
  attempt_no: number
  total_count: number
}

/** Aggregate counters for the queue header (admin_autodm_stats). */
export interface AdminAutoDMStatsJson {
  pending: number
  approved: number
  rejected: number
  total: number
  oldest_pending_at: string | null
}

export type AutoDMReviewAction = 'approve' | 'reject'

export type AutoDMWriteErrorCode = 'invalid_action' | 'request_not_found' | 'note_required'

/** admin_review_autodm_request envelope. `unchanged` means the row was already
 *  decided — a replay, not a failure. */
export interface AutoDMWriteResult {
  ok: boolean
  unchanged?: boolean
  id?: string
  status?: AutoDMRequestStatus
  error?: AutoDMWriteErrorCode
}

/** Audit trail rows for a single request (admin_autodm_request_audit). */
export interface AdminAutoDMAuditRow {
  id: string
  action: string
  actor_username: string | null
  details: Record<string, unknown> | null
  created_at: string
}

/** admin_autodm_request detail payload. */
export interface AdminAutoDMRequestDetail {
  request: {
    id: string
    creator_id: string
    instagram_handle: string
    note: string | null
    status: AutoDMRequestStatus
    admin_note: string | null
    reviewed_at: string | null
    created_at: string
    updated_at: string
    reviewer_username: string | null
    /** How many attempts this creator has made in total. */
    attempts: number
    /** Which attempt this row is, counting oldest-first (1 = first ever). */
    attempt_no: number
  }
  creator: {
    id: string
    username: string | null
    name: string
    email: string
    avatar_url: string | null
    created_at: string
    is_suspended: boolean
  }
  /** Every attempt by this creator, newest first (attempt_no 1 = newest). */
  history: {
    id: string
    instagram_handle: string
    note: string | null
    status: AutoDMRequestStatus
    admin_note: string | null
    created_at: string
    reviewed_at: string | null
    attempt_no: number
  }[]
}

/**
 * `admin_clip_list_campaigns` / `admin_clip_get_campaign` campaign row
 * (server-shaped, snake_case).
 *
 * Every lifecycle column is the stored one; `budget_remaining`,
 * `participant_count`, `clip_count` and `pending_review_count` are computed by
 * the RPC so the list needs no second round trip. `pending_review_count` counts
 * `clips` in `pending` or `under_review`, the states the Phase 3 review queue
 * will drain.
 */
export interface AdminClipCampaign {
  id: string
  title: string
  banner_url: string | null
  description: string
  instructions: string
  drive_url: string
  platforms: ClipPlatform[]
  status: ClipCampaignStatus
  budget_total: number
  budget_committed: number
  /** Computed by the RPC: `budget_total - budget_committed`. */
  budget_remaining: number
  payout_per_1k_views: number
  /** Set by the first committed reward; after that the rate is frozen. */
  rate_locked_at: string | null
  min_reward_threshold: number
  max_reward_per_submission: number | null
  participant_limit: number | null
  max_clips_per_creator: number | null
  starts_at: string
  ends_at: string | null
  published_at: string | null
  closed_at: string | null
  /** Phase 8: who closed the campaign. Projected by get_campaign, not the list. */
  closed_by?: string | null
  /** Resolved from `closed_by`, so the drawer shows @username without a fetch. */
  closed_by_username?: string | null
  created_by: string
  created_at: string
  updated_at: string
  participant_count: number
  clip_count: number
  pending_review_count: number
  /** Phase 8 counters. Maintained by the approve RPC and read from the
   *  maintained columns on get_campaign; the LIST RPC does not project them,
   *  so they are optional on this shared row type. */
  reward_totals?: number
  views_total?: number
  rewarded_clips_count?: number
  /** Participants with `status = 'stopped'`; get_campaign only. */
  stopped_participant_count?: number
}

/** One joined creator on a campaign, with their running clip tally. */
export interface AdminClipCampaignParticipant {
  id: string
  creator_id: string
  clip_code: string
  status: 'active' | 'stopped' | 'removed_by_admin' | 'completed'
  clip_count: number
  joined_at: string
  stopped_at: string | null
  stop_reason: string | null
  code_rotated_at: string | null
  /** Phase 8 money per participation, read from `clip_rewards` at fetch time.
   *  Zero with no rewards. `locked_amount` is exactly what a creator stop or
   *  the campaign close would release. */
  earned_amount: number
  locked_amount: number
  unlocked_amount: number
  creator_username: string | null
  creator_name: string
  creator_email: string
  creator_avatar_url: string | null
}

/** Sortable campaign-list columns, in the order the DataTable renders them. */
export const CLIP_SORT_KEYS = [
  'title',
  'status',
  'budget_total',
  'payout_per_1k_views',
  'starts_at',
  'participant_count',
] as const

export type ClipSortKey = (typeof CLIP_SORT_KEYS)[number]
export type ClipSortDir = 'asc' | 'desc'

/**
 * `admin_clip_create_campaign` / `admin_clip_update_campaign` payload. The
 * create RPC takes every field; the update RPC takes only the changed keys, so
 * both share one partial shape and the form sends the full set on create.
 */
export interface AdminClipCampaignInput {
  title: string
  banner_url: string | null
  description: string
  instructions: string
  drive_url: string
  platforms: ClipPlatform[]
  budget_total: number
  payout_per_1k_views: number
  min_reward_threshold: number
  max_reward_per_submission: number | null
  participant_limit: number | null
  max_clips_per_creator: number | null
  starts_at: string
  ends_at: string | null
}

/** Budget figures for the drawer's Budget tab, split out by the detail RPC so
 *  the tab never re-derives them. `committed` is always 0 until Phase 7. */
export interface AdminClipCampaignBudget {
  total: number
  committed: number
  remaining: number
  payout_per_1k_views: number
  rate_locked_at: string | null
  min_reward_threshold: number
  max_reward_per_submission: number | null
}

/** `admin_clip_get_campaign` payload: campaign, participants and budget. */
export interface AdminClipCampaignDetail {
  campaign: AdminClipCampaign
  participants: AdminClipCampaignParticipant[]
  budget: AdminClipCampaignBudget
  /** Phase 8: the close dialog's consequence list, server-computed so the
   *  client can never mis-sum it. Present only while a close is actually
   *  possible (published or paused); a draft or already-closed campaign
   *  answers null because the Stop & close dialog never opens for it. */
  close_preview: AdminClipClosePreview | null
}

/**
 * `admin_clip_campaign_report` payload (Phase 10). The whole campaign report
 * in one request: stored budget/counter figures, pending liability (locked
 * rewards - committed but not yet withdrawable), the submission funnel,
 * per-platform clips+views, and per-participant money read from
 * `clip_rewards`. An empty campaign returns zeros and empty arrays, never
 * nulls. Money here is `clip_rewards` truth, in server numeric precision.
 */
export interface AdminClipCampaignReport {
  campaign: {
    id: string
    title: string
    status: AdminClipCampaign['status']
    platforms: string[]
    budget_total: number
    budget_committed: number
    budget_remaining: number
    reward_totals: number
    views_total: number
    rewarded_clips_count: number
    /** Locked rewards: committed, not yet withdrawable. */
    pending_liability: number
    avg_reward_per_clip: number
    /** Achieved spend per 1,000 verified views; 0 when views_total is 0. */
    spend_per_1k: number
    offered_rate: number
  }
  funnel: {
    submitted: number
    approved: number
    rejected: number
  }
  platforms: {
    platform: string
    clips: number
    views: number
  }[]
  participants: {
    creator_id: string
    creator_name: string
    status: 'active' | 'stopped' | 'removed_by_admin' | 'completed'
    clips: number
    views: number
    earned: number
    locked: number
    unlocked: number
  }[]
  generated_at: string
}

export type AdminClipCampaignReportResult =
  | ({ ok: true } & AdminClipCampaignReport)
  | { ok: false; error: 'campaign_not_found' | 'not_authorized' | string }

/** What closing the campaign would do, counted by `admin_clip_get_campaign`
 *  under the campaign lock so the confirm dialog previews real figures. */
export interface AdminClipClosePreview {
  /** Total participants on the campaign (all statuses). */
  participants: number
  /** Already stopped by their creators; close leaves these untouched. */
  stopped_participants: number
  /** Approved clips (money already created). */
  approved_clips: number
  /** Rejected clips. */
  rejected_clips: number
  /** Pending / under_review / deferred clips the close would lapse. */
  lapsed_will_lapse: number
  /** Locked rewards the close would unlock. */
  locked_count: number
  /** Their value. */
  locked_amount: number
  /** Budget not yet turned into rewards (`budget_total - total rewarded`). */
  budget_outstanding: number
}

/**
 * `admin_clip_close_campaign` payload.
 *
 * The fresh arm carries the full result panel: clips lapsed, participations
 * completed, locks released and the final budget figures. A second close on an
 * already-closed campaign answers `already_closed: true` with only the id and
 * the original `closed_at`, so the type's figure keys are present on the fresh
 * arm only.
 */
export type AdminClipCloseResult =
  | {
      ok: true
      /** False on a fresh close; true on the already-closed arm. */
      unchanged: boolean
      status: 'closed'
      campaign_id: string
      /** True when the campaign was already closed and nothing was written. */
      already_closed?: boolean
      closed_at: string
      /** Undecided clips that were lapsed (`lapse_reason = 'campaign_closed'`). */
      lapsed_clips: number
      participants: number
      stopped_participants: number
      /** Active participations flipped to `completed`. */
      completed_participants: number
      approved_clips: number
      rejected_clips: number
      unlocked_count: number
      unlocked_amount: number
      reward_totals: number
      views_total: number
      rewarded_clips_count: number
      budget_total: number
      budget_committed: number
      budget_outstanding: number
    }
  | { ok: false; error: string }

/** The `ok:true` arm on its own; the API layer throws for every `ok:false`. */
export type AdminClipCloseSuccess = Extract<AdminClipCloseResult, { ok: true }>

/** `admin_clip_list_campaigns` payload. */
export interface AdminClipCampaignList {
  campaigns: AdminClipCampaign[]
}

/**
 * Every campaign write RPC answers with the `{ok, ...}` JSONB envelope rather
 * than a transport error, so a business refusal (an incomplete campaign, a
 * rate-locked rate, a non-deletable row) is a value the caller can branch on.
 * The API layer converts the `ok:false` arm into a mapped `Error`, so a
 * mutation's `error` branch is unreachable from React state.
 */
export type AdminClipCampaignWriteResult =
  | {
      ok: true
      campaign_id: string
      changed: boolean
      /** publish / pause report the status the campaign ended up in. */
      status?: ClipCampaignStatus
      /** publish reports the write-once go-live timestamp. */
      published_at?: string | null
      /** delete echoes the id it removed. */
      unchanged?: boolean
    }
  | {
      ok: false
      error: AdminClipCampaignErrorCode
      /** delete distinguishes `not_draft` from `has_participants`. */
      reason?: 'not_draft' | 'has_participants'
      status?: string
      participant_count?: number
    }

/**
 * The `ok:true` arm on its own. The API layer throws for every `ok:false`, so
 * this is what a resolved mutation carries - which is why callers never have to
 * narrow before reading `campaign_id` or `changed`.
 */
export type AdminClipCampaignWriteSuccess = Extract<AdminClipCampaignWriteResult, { ok: true }>

/** The `invalid_*` / business codes `admin_clip_*` RPCs return. Every one maps
 *  to a human message in `errors.ts`. Phase 3 adds participation/join codes. */
export type AdminClipCampaignErrorCode =
  | 'invalid_payload'
  | 'campaign_not_found'
  | 'campaign_not_deletable'
  | 'campaign_not_published'
  | 'campaign_already_published'
  | 'campaign_closed'
  | 'rate_locked'
  | 'unchanged'
  | 'invalid_title'
  | 'invalid_description'
  | 'invalid_instructions'
  | 'invalid_drive_url'
  | 'invalid_banner_url'
  | 'invalid_platforms'
  | 'invalid_budget'
  | 'invalid_payout_rate'
  | 'invalid_min_reward_threshold'
  | 'invalid_max_reward'
  | 'invalid_participant_limit'
  | 'invalid_max_clips'
  | 'invalid_schedule'
  | 'pin_required'
  | 'not_authorized'
  // Phase 3 participation errors
  | 'campaign_not_open'
  | 'campaign_full'
  | 'not_participant'
  | 'already_stopped'
  | 'code_generation_failed'
  | 'invalid_reason'

/** Phase 3: creator browse campaigns response (with can_join + reason_unavailable) */
export interface ClipCampaignBrowseRow extends AdminClipCampaign {
  can_join: boolean
  reason_unavailable: string | null
}

/** Phase 3: creator join campaign response */
export interface ClipJoinCampaignResult {
  ok: boolean
  campaign_id: string
  clip_code: string
  joined_at: string
  unchanged: boolean
}

/** Phase 3: creator my campaigns response */
export interface ClipMyCampaignsRow {
  participation_id: string
  campaign_id: string
  clip_code: string
  participation_status: 'active' | 'stopped' | 'removed_by_admin' | 'completed'
  joined_at: string
  stopped_at: string | null
  stop_reason: string | null
  code_rotated_at: string | null
  title: string
  banner_url: string | null
  description: string
  platforms: ClipPlatform[]
  budget_total: number
  budget_committed: number
  payout_per_1k_views: number
  min_reward_threshold: number
  max_reward_per_submission: number | null
  participant_limit: number | null
  max_clips_per_creator: number | null
  starts_at: string
  ends_at: string | null
  campaign_status: string
  published_at: string | null
  closed_at: string | null
  clip_count: number
  pending_clips: number
  under_review_clips: number
  approved_clips: number
  rejected_clips: number
  deferred_clips: number
  lapsed_clips: number
}

/** Phase 3: admin rotate code response. */
export type AdminClipRotateCodeResult =
  | { ok: true; clip_code: string; rotated_at: string; unchanged: boolean }
  | { ok: false; error: string }

/** Phase 3: admin remove participant response. */
export type AdminClipRemoveParticipantResult =
  | { ok: true; unchanged: boolean }
  | { ok: false; error: string }

export type AdminClipRotateCodeSuccess = Extract<AdminClipRotateCodeResult, { ok: true }>
export type AdminClipRemoveParticipantSuccess = Extract<
  AdminClipRemoveParticipantResult,
  { ok: true }
>

/**
 * The six campaign fields that are platform-money terms. A patch naming any of
 * them needs a PIN token; a patch confined to the rest does not. Mirrors the
 * server's allow-list exactly - if the two drift, the server is the authority
 * and will refuse with `pin_required`. The runtime list lives in
 * `features/admin/clips/lib/campaignMeta.ts`.
 */
export type ClipCampaignFinancialField =
  | 'budget_total'
  | 'payout_per_1k_views'
  | 'min_reward_threshold'
  | 'max_reward_per_submission'
  | 'participant_limit'
  | 'max_clips_per_creator'

// -----------------------------------------------------------------------------
// Phase 5 - the admin review queue
// -----------------------------------------------------------------------------

/**
 * One row of the review queue: `admin_clip_list_clips`.
 *
 * `valid_views` and `reward_amount` are BOTH null throughout Phase 5. Phase 6
 * writes view counts and Phase 7 writes rewards, and until then the queue shows a
 * placeholder rather than a number - a "0" here would be a claim about a video
 * nobody has counted, and a fabricated reward would be worse still. They are
 * projected anyway so the columns come from the authoritative tables and Phase 7
 * needs no second projection.
 */
export interface AdminClipRow {
  id: string
  campaign_id: string
  campaign_title: string
  participation_id: string
  creator_id: string
  creator_username: string | null
  creator_name: string | null
  platform: ClipPlatform
  url: string
  canonical_url: string
  status: ClipStatus
  /** Null until Phase 6. Render as a placeholder, never as 0. */
  valid_views: number | null
  /** Null until Phase 7. Render as a placeholder, never as 0. */
  reward_amount: number | null
  clip_code_snapshot: string
  submitted_at: string
  /** Who holds the claim, or null. The active-review signal for Phase 5. */
  reviewer_id: string | null
  reviewer_username: string | null
  reviewer_name: string | null
  review_started_at: string | null
  reviewed_by: string | null
  reviewed_at: string | null
  rejection_reason: ClipRejectionReason | null
  checklist: ClipChecklist | null
  /** Server-derived from `checklist`; null until a reviewer saves one. */
  checklist_outcome: ClipChecklistOutcome | null
  created_at: string
  updated_at: string
}

/**
 * The summary tiles, counted by the RPC over the queue's campaign scope only.
 *
 * `in_review` counts clips that are `pending` AND claimed, which is what "being
 * reviewed" means in Phase 5: this phase never writes `under_review`, so a tile
 * keyed on that status would read zero forever.
 */
export interface AdminClipQueueStats {
  pending: number
  in_review: number
  approved: number
  rejected: number
  /** Phase 7: summed over the queue's campaign scope, so the fifth tile can
   *  show "Locked this campaign" without a second round-trip. */
  budget_total: number
  budget_committed: number
}

/** `admin_clip_list_clips` payload: `{ok, data, count, stats}`. */
export interface AdminClipQueueResult {
  ok: true
  data: AdminClipRow[]
  /** Rows on THIS page, not the campaign total. Use `stats` for totals. */
  count: number
  stats: AdminClipQueueStats
}

/**
 * One clip for the drawer, with the campaign context and the participation's
 * CURRENT code alongside the snapshot taken at submission.
 *
 * Having both is the point: `clips_url_guard` freezes `clip_code_snapshot` at
 * submit, and an admin rotated code afterwards (Phase 3) legitimately changes
 * what the creator's code is NOW. Comparing the two is how a reviewer judges
 * whether the code in a caption is the right one, rather than guessing.
 */
export interface AdminClipDetail {
  id: string
  campaign_id: string
  campaign_title: string
  /** Phase 8: the campaign's lifecycle status, so the review drawer can refuse
   *  a decision on a clip whose campaign the close lapsed without a second
   *  campaign fetch. */
  campaign_status: ClipCampaignStatus
  campaign_platforms: ClipPlatform[]
  campaign_payout_per_1k_views: number
  campaign_min_reward_threshold: number
  campaign_max_reward_per_submission: number | null
  participation_id: string
  participation_status: ClipParticipationStatus
  current_clip_code: string
  clip_code_snapshot: string
  code_rotated_at: string | null
  stopped_at: string | null
  creator_id: string
  creator_username: string | null
  creator_name: string | null
  platform: ClipPlatform
  url: string
  canonical_url: string
  status: ClipStatus
  valid_views: number | null
  reward_amount: number | null
  rejection_reason: ClipRejectionReason | null
  reviewer_id: string | null
  reviewer_username: string | null
  reviewer_name: string | null
  review_started_at: string | null
  reviewed_by: string | null
  reviewed_at: string | null
  checklist: ClipChecklist | null
  checklist_outcome: ClipChecklistOutcome | null
  submitted_at: string
  created_at: string
  updated_at: string
}

/**
 * One append-only trail entry, from `admin_clip_get_clip`.
 *
 * The RPC returns these oldest-first (the order they were written, and the order
 * `clip_clip_history` uses). The admin trail renders newest-first by reversing a
 * copy, so the data arrives in log order and the display order is a view concern.
 */
export interface AdminClipReviewRow {
  id: string
  action: ClipReviewAction
  admin_id: string
  admin_username: string | null
  admin_name: string | null
  valid_views_before: number | null
  valid_views_after: number | null
  reward_amount: number | null
  rejection_reason: ClipRejectionReason | null
  note: string | null
  created_at: string
}

/** `admin_clip_get_clip` payload: `{ok, clip, reviews}`. */
export interface AdminClipDetailResult {
  ok: true
  clip: AdminClipDetail
  reviews: AdminClipReviewRow[]
}

/**
 * The codes a Phase 5 review RPC can refuse with.
 *
 * Each one maps to a human message in `errors.ts`. `not_authorized` is shared
 * with every admin surface and means the PIN was missing, wrong or expired - the
 * PIN modal reopens on it.
 */
/**
 * The codes a Phase 5 review RPC can answer with.
 *
 * Exactly the codes the SQL emits, no more: a missing, wrong or expired PIN is
 * `not_authorized` (there is no separate "please re-enter your PIN" code, so the
 * PIN modal is driven by catching that one), and the rest are raised as SQLSTATEs
 * or returned on the `{ok:false}` arm. Each maps to a human message in
 * `errors.ts`.
 */
export type AdminClipReviewErrorCode =
  | 'clip_not_found'
  | 'invalid_status'
  | 'already_claimed'
  | 'invalid_rejection_reason'
  | 'invalid_note'
  | 'invalid_checklist'
  | 'invalid_checklist_outcome'
  | 'not_authorized'

/** Shared shape of claim / release / defer / reject, which all answer `{ok, ...}`. */
export type AdminClipReviewWriteResult =
  | {
      ok: true
      /** False when the action was already true and nothing was written. */
      unchanged: boolean
      /** claim reports whether the clip ended up held by this admin. */
      claimed?: boolean
      /** The status the clip ended up in. defer keeps `pending`. */
      status?: ClipStatus
      rejection_reason?: ClipRejectionReason | null
      review_started_at?: string | null
      /** The outcome the server derived from the submitted checklist. */
      checklist_outcome?: ClipChecklistOutcome | null
    }
  | { ok: false; error: AdminClipReviewErrorCode }

/** The `ok:true` arm on its own; the API layer throws for every `ok:false`. */
export type AdminClipReviewWriteSuccess = Extract<AdminClipReviewWriteResult, { ok: true }>

// -----------------------------------------------------------------------------
// Phase 6 - manual valid-view verification
// -----------------------------------------------------------------------------

/**
 * The field a Phase 6 validation failure is about.
 *
 * The RPC returns its input rejections instead of raising them, so the drawer
 * can put the sentence next to the offending field rather than in a toast. The
 * values are exactly the ones `admin_clip_set_views` can send.
 */
export type AdminClipSetViewsField = 'valid_views' | 'source_note' | 'checklist'

/**
 * `admin_clip_set_views` payload.
 *
 * Two families of failure. `clip_not_found` and `invalid_status` are the same
 * codes every other review write uses and are already worded in `errors.ts`.
 * `validation_error` is the Phase 6 one: it carries the sentence the server
 * wrote plus the field it belongs to, because a generic message such as "we
 * couldn't complete that request" would tell the admin nothing about which of
 * their three inputs was wrong.
 *
 * On an approved clip whose figure changed, the server also re-prices the
 * locked reward: `reward_recalculated` is then true and the amount fields
 * carry the movement. `budget_exceeded` refuses the whole edit (nothing is
 * written); `reward_not_found` means the approved clip has no reward row,
 * which is a ledger inconsistency the server refuses to paper over.
 *
 * `not_authorized` is raised as a 42501 rather than returned, so it reaches the
 * caller through PostgREST's error object and not this payload - it is named in
 * the union only to keep the type honest about the full set of codes.
 */
export type AdminClipSetViewsResult =
  | {
      ok: true
      /** What the clip now holds. */
      valid_views: number
      /** What it held before this call; null when this is the first figure. */
      previous_valid_views: number | null
      /** False when the figure already matched - the UI skips its toast then. */
      changed: boolean
      /** True when the edit re-priced an approved clip's locked reward. */
      reward_recalculated: boolean
      /** The reward before this call; null when nothing was re-priced. */
      previous_reward_amount: number | null
      /** The reward after this call; null when nothing was re-priced. */
      reward_amount: number | null
      /** Signed movement posted to the ledger; null when nothing was re-priced. */
      reward_delta: number | null
      /** The adjustment ledger row for the delta; null when no delta was posted. */
      ledger_delta_id: string | null
      /** Whether the re-priced reward is still locked; null when not re-priced. */
      locked: boolean | null
      clip_id: string
      campaign_id: string
      creator_id: string
      payout_per_1k_views: number
      budget_total: number
      budget_committed: number
      budget_remaining: number
    }
  | {
      ok: false
      error:
        | 'clip_not_found'
        | 'campaign_not_found'
        | 'invalid_status'
        | 'campaign_closed'
        | 'budget_exceeded'
        | 'reward_not_found'
        | 'not_authorized'
        | 'validation_error'
      /** Present only for `validation_error`. */
      field?: AdminClipSetViewsField
      /** Present only for `validation_error`: the server's own sentence. */
      message?: string
    }

/** The `ok:true` arm on its own; the API layer throws for every `ok:false`. */
export type AdminClipSetViewsSuccess = Extract<AdminClipSetViewsResult, { ok: true }>

// -----------------------------------------------------------------------------
// Phase 7 - approve and credit
// -----------------------------------------------------------------------------

/**
 * The eight checks an admin affirms before money moves.
 *
 * Key names mirror `v_keys` in `admin_clip_approve_clip`: every key must be
 * present and `true` or the server answers `verification_incomplete` and writes
 * nothing. The keys live in `features/admin/clips/lib/approvalChecklist.ts`
 * with their labels; this type is the wire shape `p_verification` takes.
 */
export type AdminApproveVerification = Record<
  | 'url_opened'
  | 'platform_correct'
  | 'content_matches_brief'
  | 'ownership_confirmed'
  | 'code_present'
  | 'code_matches'
  | 'requirements_met'
  | 'views_counted',
  boolean
>

/**
 * The codes the approve WRITE arm can answer with.
 *
 * Exactly the seven business conditions in the SQL. `not_authorized` is not
 * here because it is raised as a 42501 and reaches the caller through
 * PostgREST's error object, which `adminRpcError` words from its shared map.
 */
export type AdminClipApproveErrorCode =
  | 'clip_not_found'
  | 'campaign_not_found'
  | 'invalid_status'
  | 'checklist_not_passed'
  | 'views_not_recorded'
  | 'verification_incomplete'
  | 'budget_exceeded'

/**
 * `admin_clip_approve_clip(p_dry_run => true)` payload.
 *
 * Always `ok: true` - a dry run never raises on a business condition; it
 * reports the first gate that would refuse as `blocked_reason` while still
 * showing the figures it would pay. The figure keys are optional because the
 * clip-not-found / campaign-not-found arm returns only the envelope, and the
 * already-approved arm answers from the existing reward instead of a fresh
 * computation.
 */
export interface AdminClipApproveDryRun {
  ok: true
  dry_run: true
  would_succeed: boolean
  /** The first gate the write path would fail, or null when it would pay. */
  blocked_reason: string | null
  verification_ok: boolean
  /** Present whenever the clip and campaign exist and the clip is undecided. */
  valid_views?: number | null
  payout_per_1k_views?: number | null
  gross?: number | null
  capped?: boolean | null
  amount?: number | null
  min_reward_threshold?: number | null
  max_reward_per_submission?: number | null
  budget_total?: number
  budget_committed?: number
  budget_remaining?: number
  budget_remaining_after?: number | null
  /** Only on the `already_approved` arm: what the existing reward paid. */
  already_approved_amount?: number
  credited_at?: string | null
}

/**
 * `admin_clip_approve_clip` write payload, `ok:true` arm.
 *
 * Two shapes share it. A fresh approval carries the budget figures; a retry
 * (`already_approved: true`, including the schema-level unique race arm) answers
 * from the reward that already exists and never restates the budget, so the
 * budget keys and `gross` are optional.
 */
export interface AdminClipApproveSuccess {
  ok: true
  /** True when the money already existed and nothing was written this call. */
  already_approved: boolean
  status: 'approved'
  /** Whether the reward landed locked. Normally true; Phase 8 creates it
   *  already unlocked (reason `stopped_before_approval`) when the creator
   *  stopped participation before this approval landed, and the maker stops
   *  the campaign upfront. */
  locked: boolean
  clip_rewards_id: string
  ledger_entry_id: string
  amount: number
  valid_views: number
  payout_per_1k_views?: number
  capped: boolean
  gross?: number
  budget_total?: number
  budget_committed?: number
  budget_remaining?: number
  credited_at: string
}

/** `{ok:false}` arm of the write path; context varies with the code. */
export interface AdminClipApproveError {
  ok: false
  error: AdminClipApproveErrorCode
  /** `invalid_status` only. */
  status?: ClipStatus
  /** `checklist_not_passed` only: what the server derived from the ticks. */
  checklist_outcome?: ClipChecklistOutcome | null
  /** `views_not_recorded` / `budget_exceeded`. */
  valid_views?: number | null
  /** `budget_exceeded` only: what the credit would have been. */
  amount?: number
  payout_per_1k_views?: number
  budget_total?: number
  budget_committed?: number
  budget_remaining?: number
}
