import type { AutoDMRequestStatus, BalanceSummary, PricingType, Role, StoreJson, Withdrawal } from '../../../lib/types'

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
export type LedgerType = 'sale' | 'withdrawal' | 'withdrawal_reversal' | 'adjustment'
export type LedgerReferenceType = 'order' | 'booking' | 'withdrawal'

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

/** A single per-creator balance sheet row (admin_balances entry). */
export interface AdminBalanceRow {
  creator_id: string
  creator_username: string | null
  creator_name: string | null
  creator_email: string
  current_balance: number
  pending_debits: number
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