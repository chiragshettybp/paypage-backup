import type { BalanceSummary, Role, StoreJson, Withdrawal } from '../../../lib/types'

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