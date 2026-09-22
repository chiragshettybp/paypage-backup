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