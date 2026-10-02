export type Role = 'creator' | 'admin'

export type ProductStatus = 'draft' | 'published' | 'archived'
export type SessionStatus = 'inactive' | 'active' | 'archived'
export type SlotStatus = 'available' | 'reserved' | 'booked' | 'cancelled'
export type OrderStatus = 'pending' | 'paid' | 'failed' | 'refunded'
export type BookingStatus = 'pending' | 'confirmed' | 'completed' | 'cancelled' | 'failed'
export type PaymentStatus = 'created' | 'pending' | 'authorized' | 'captured' | 'failed' | 'refunded'
export type WithdrawalStatus = 'pending' | 'approved' | 'rejected' | 'completed'
/** A creator's AutoDM access lifecycle. `none` is the derived state for a
 *  creator who has never submitted; it has no stored row. */
export type AutoDMStatus = 'none' | 'pending' | 'approved' | 'rejected'
export type AutoDMRequestStatus = Exclude<AutoDMStatus, 'none'>
export type LedgerType = 'sale' | 'withdrawal' | 'withdrawal_reversal' | 'adjustment'
export type StoreJson = Record<string, string>

/**
 * Pricing mode for both Digital Products and 1:1 Sessions.
 *
 * Re-exported from the single pricing domain so every layer shares one type;
 * the full rules live in `src/lib/pricing.ts`.
 */
export type { PricingType } from './pricing'
import type { PricingType } from './pricing'

export interface Profile {
  id: string
  email: string
  name: string
  username: string | null
  avatar_url: string | null
  bio: string
  social_links: StoreJson
  phone: string | null
  terms_accepted_at: string | null
  payout_details: Record<string, unknown>
  role: Role
  is_suspended: boolean
  storefront_visible: boolean
  created_at: string
  updated_at: string
}

export interface StorefrontProfile {
  id: string
  username: string | null
  name: string
  avatar_url: string | null
  bio: string
  social_links: StoreJson
  storefront_visible: boolean
}

export interface PlatformSettings {
  id: number
  commission_rate: number
  transaction_fee_rate: number
  minimum_withdrawal_amount: number
  version: number
  admin_pin_expiry_minutes: number
  audit_retention_days: number | null
  operational_captured_age_hours: number
  operational_approved_age_days: number
  profit_margin_rate: number
  razorpay_fee_rate: number
  currency: string
  updated_by: string | null
  updated_at: string
}

/**
 * The storefront is a single ordered list of draggable "components". This is
 * the ONE component model used by BOTH the builder and the public page — it is
 * the shared contract. There is no second/parallel storefront system.
 *
 * The model is stored inline inside `StorefrontConfig.components` (which lives
 * in `creator_storefront.config` jsonb), so publishing/show-hide/reorder are
 * pure client-side edits to that one jsonb blob — no competing table.
 */
export type ComponentKind =
  | 'profile'
  | 'stats'
  | 'badges'
  | 'categories'
  | 'products'
  | 'sessions'
  | 'testimonials'
  | 'custom_card'
  | 'text'
  | 'button'
  | 'testimonial_cta'
  | 'faq'
  | 'footer'

export type StorefrontComponent =
  | { kind: 'profile'; visible: boolean }
  | { kind: 'stats'; visible: boolean }
  | { kind: 'badges'; visible: boolean; badges: StorefrontBadgeConfig[] }
  | { kind: 'categories'; visible: boolean }
  | { kind: 'products'; visible: boolean }
  | { kind: 'sessions'; visible: boolean }
  | { kind: 'testimonials'; visible: boolean }
  | { kind: 'custom_card'; visible: boolean; card: CustomCardContent }
  | { kind: 'text'; visible: boolean; text: TextContent }
  | { kind: 'button'; visible: boolean; button: ButtonContent }
  | { kind: 'testimonial_cta'; visible: boolean; cta: TextContent }
  | { kind: 'faq'; visible: boolean }
  | { kind: 'footer'; visible: boolean }

export interface StorefrontBadgeConfig {
  label: string
  icon: string
  kind: 'accent' | 'outline' | 'gold'
}

export interface CustomCardContent {
  title: string
  description: string
  icon: string
  linkUrl: string | null
  linkLabel: string | null
}

export interface TextContent {
  content: string
  align: 'left' | 'center' | 'right'
}

export interface ButtonContent {
  label: string
  url: string
}

/**
 * Component types the builder may add via the "Add component" picker, in
 * insertion order. `profile`, `stats`, `footer` are always present (created on
 * storefront init) and cannot be removed — but can be hidden.
 */
export const STOREFRONT_COMPONENT_TYPES = [
  'testimonials',
  'categories',
  'products',
  'sessions',
  'custom_card',
  'text',
  'button',
  'testimonial_cta',
  'faq',
] as const

export type StorefrontComponentType = (typeof STOREFRONT_COMPONENT_TYPES)[number]

export const STOREFRONT_CATEGORIES = [
  { value: 'all', label: 'All' },
  { value: 'sessions', label: '1:1 Call' },
  { value: 'products', label: 'Digital Products' },
] as const

export type StorefrontCategoryValue = (typeof STOREFRONT_CATEGORIES)[number]['value']

export interface StorefrontCardContent {
  title: string
  description: string
  icon: string
}

export interface BlurredComponentToken {
  badgeBackground: string
  badgeText: string
  accent: string
  primaryText: string
  secondaryText: string
  cardBackground: string
  cardBorder: string
  buttonBackground: string
  buttonText: string
}

export interface StorefrontTheme {
  headerBackground: string
  headerText: string
  pageBackground: string
  primaryText: string
  secondaryText: string
  accent: string
  buttonBackground: string
  buttonText: string
  cardBackground: string
  cardBorder: string
  badgeBackground: string
  badgeText: string
  tabActiveBackground: string
  tabActiveText: string
  tabInactiveBackground: string
  tabInactiveText: string
  fontFamily: string
  contentType: 'products' | 'grid'
}

export interface StorefrontConfig {
  heroTitle: string
  tagline: string
  accentColor: string
  backgroundUrl: string | null
  bannerText: string
  showProducts: boolean
  showSessions: boolean
  showTestimonials: boolean
  components: StorefrontComponent[]
  theme: StorefrontTheme
}

export interface CreatorStorefront {
  creator_id: string
  config: StorefrontConfig
  is_published: boolean
  published_at: string | null
  updated_at: string
  /** Provenance of the last applied prebuilt theme (copy-on-apply; config already holds the tokens). */
  applied_theme_id: string | null
}

export interface StorefrontProduct {
  id: string
  creator_id: string
  title: string
  description: string
  price: number
  pricing_type: PricingType
  minimum_price: number | null
  suggested_price: number | null
  thumbnail_url: string | null
  status: ProductStatus
  is_featured: boolean
  is_bestseller: boolean
  created_at: string
}

export interface StorefrontSession {
  id: string
  creator_id: string
  title: string
  description: string
  duration_minutes: number
  price: number
  pricing_type: PricingType
  minimum_price: number | null
  suggested_price: number | null
  status: SessionStatus
  is_featured: boolean
  is_bestseller: boolean
  created_at: string
}

export interface PublicStorefront {
  profile: StorefrontProfile
  config: StorefrontConfig | null
  products: StorefrontProduct[]
  sessions: StorefrontSession[]
  testimonials: StorefrontTestimonial[]
  faq: StorefrontFaqItem[]
  stats: StorefrontStats
}

export interface Testimonial {
  id: string
  creator_id: string
  customer_name: string
  customer_designation: string | null
  content: string
  rating: number | null
  is_pinned: boolean
  is_published: boolean
  position: number
  created_at: string
  updated_at: string
}

export type StorefrontTestimonial = Pick<
  Testimonial,
  | 'id'
  | 'creator_id'
  | 'customer_name'
  | 'customer_designation'
  | 'content'
  | 'rating'
  | 'is_pinned'
  | 'position'
  | 'created_at'
>

export interface FaqItem {
  id: string
  creator_id: string
  question: string
  answer: string
  is_published: boolean
  position: number
  created_at: string
  updated_at: string
}

export type StorefrontFaqItem = Pick<FaqItem, 'id' | 'question' | 'answer' | 'position'>

export interface StorefrontStats {
  rating_avg: number | null
  rating_count: number
  testimonials_count: number
  bookings_count: number | null
}

export interface Product {
  id: string
  creator_id: string
  title: string
  description: string
  /** Canonical fixed price. Meaningful only when pricing_type = 'fixed'. */
  price: number
  pricing_type: PricingType
  minimum_price: number | null
  suggested_price: number | null
  thumbnail_url: string | null
  file_path: string | null
  status: ProductStatus
  is_featured: boolean
  is_bestseller: boolean
  created_at: string
  updated_at: string
}

export interface Session {
  id: string
  creator_id: string
  title: string
  description: string
  duration_minutes: number
  /** Canonical fixed price. Meaningful only when pricing_type = 'fixed'. */
  price: number
  pricing_type: PricingType
  minimum_price: number | null
  suggested_price: number | null
  status: SessionStatus
  is_featured: boolean
  is_bestseller: boolean
  created_at: string
  updated_at: string
}

export interface SessionSlot {
  id: string
  session_id: string
  start_time: string
  end_time: string
  status: SlotStatus
  created_at: string
}

export interface Order {
  id: string
  product_id: string | null
  seller_creator_id: string
  buyer_creator_id: string | null
  buyer_name: string
  buyer_email: string
  gross_amount: number
  commission_rate: number | null
  commission_amount: number | null
  transaction_fee_rate: number | null
  transaction_fee_amount: number | null
  creator_net_amount: number | null
  fee_config_version: number
  // Pricing snapshot, frozen at purchase time. Never recomputed from the
  // catalogue, so later price edits can never rewrite history.
  pricing_type: PricingType
  priced_fixed_amount: number | null
  priced_minimum_amount: number | null
  priced_suggested_amount: number | null
  customer_selected_amount: number | null
  is_free: boolean
  status: OrderStatus
  created_at: string
  updated_at: string
}

export interface Booking {
  id: string
  session_id: string | null
  slot_id: string | null
  seller_creator_id: string
  buyer_creator_id: string | null
  buyer_name: string
  buyer_email: string
  gross_amount: number
  commission_rate: number | null
  commission_amount: number | null
  transaction_fee_rate: number | null
  transaction_fee_amount: number | null
  creator_net_amount: number | null
  fee_config_version: number
  // Pricing snapshot, frozen at purchase time. Never recomputed from the
  // catalogue, so later price edits can never rewrite history.
  pricing_type: PricingType
  priced_fixed_amount: number | null
  priced_minimum_amount: number | null
  priced_suggested_amount: number | null
  customer_selected_amount: number | null
  is_free: boolean
  status: BookingStatus
  created_at: string
  updated_at: string
}

export interface Payment {
  id: string
  reference_type: 'order' | 'booking'
  reference_id: string
  seller_creator_id: string
  razorpay_order_id: string | null
  razorpay_payment_id: string | null
  amount: number
  currency: string
  status: PaymentStatus
  verified_at: string | null
  created_at: string
  updated_at: string
}

export interface LedgerEntry {
  id: string
  creator_id: string
  type: LedgerType
  amount: number
  reference_type: string | null
  reference_id: string | null
  balance_before: number
  balance_after: number
  created_at: string
}

export interface Withdrawal {
  id: string
  creator_id: string
  amount: number
  status: WithdrawalStatus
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

export interface CheckoutIntent {
  payment_id: string
  order_id: string | null // PayPage order id
  booking_id: string | null // PayPage booking id
  razorpay_order_id: string | null
  amount: number // paise
  currency: string
  item: { title: string; price: number }
  reference_type: 'order' | 'booking'
  reference_id: string
  status?: VerifiedPaymentStatus
  /** Set on the ₹0 path: no gateway was involved. */
  is_free?: boolean
}

export type VerifiedPaymentStatus =
  | 'created'
  | 'pending'
  | 'authorized'
  | 'captured'
  | 'failed'
  | 'refunded'

export interface VerifiedPayment {
  status: VerifiedPaymentStatus
  payment_id: string | null
  order_id: string | null
  booking_id: string | null
  reference_type?: 'order' | 'booking'
  reference_id?: string
  amount?: number
  currency?: string
  access_token?: string | null
  buyer_email?: string | null
  item_title?: string | null
  product_id?: string | null
  booking?: { start_time?: string; end_time?: string } | null
  slot_unavailable?: boolean
  /** A ₹0 purchase: no gateway, no money movement. */
  is_free?: boolean
}

export interface DeliveryInfo {
  type: 'order' | 'booking'
  item_title: string | null
  buyer_email: string | null
  download_url?: string | null
  expires_at?: string | null
  file_unavailable?: boolean
  duration_minutes?: number | null
  booking_status?: string | null
  booking?: { start_time: string; end_time: string } | null
}

export interface CheckoutItemSummary {
  id: string
  title: string
  price: number
  pricing_type: PricingType
  minimum_price: number | null
  suggested_price: number | null
  thumbnail_url: string | null
  creator_username: string | null
  slot: { id: string; start_time: string; end_time: string } | null
}

// ---------------------------------------------------------------------------
// Phase 7 — Financial engine read models (all derived from the append-only
// ledger / snapshotted transaction rows; no stored balances anywhere)
// ---------------------------------------------------------------------------
export interface BalanceSummary {
  available: number
  pending: number
  total_earned: number
  invariant_ok: boolean
  currency: string
}

export interface EnrichedOrder extends Order {
  product_title: string | null
  product_thumbnail_url: string | null
  seller_username: string | null
  buyer_username: string | null
  total_count: number
}

export interface EnrichedBooking extends Booking {
  session_title: string | null
  duration_minutes: number | null
  slot_start_time: string | null
  slot_end_time: string | null
  seller_username: string | null
  buyer_username: string | null
  total_count: number
}

export interface TransactionRow extends LedgerEntry {
  item_title: string | null
  gross_amount: number | null
  commission_rate: number | null
  commission_amount: number | null
  transaction_fee_rate: number | null
  transaction_fee_amount: number | null
  creator_net_amount: number | null
  withdrawal_status: WithdrawalStatus | null
  failure_reason: string | null
  reference_id: string | null
  total_count: number
}

export interface Paged<T> {
  rows: T[]
  total: number
}