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
export type LedgerType =
  | 'sale'
  | 'withdrawal'
  | 'withdrawal_reversal'
  | 'adjustment'
  /** A clipping reward credited by the admin approve action (Phase 7). Unlike
   *  every other type, a zero amount is legal here and the money sits locked
   *  until Phase 8. */
  | 'clip_reward'
/** A clipping campaign's lifecycle. `deleted` exists in the DB check for
 *  history, but an admin campaign is only ever listed in these four states. */
export type ClipCampaignStatus = 'draft' | 'published' | 'paused' | 'closed'
/** Short-form video platforms a campaign accepts clips on. */
export type ClipPlatform = 'instagram' | 'youtube' | 'tiktok'
/**
 * A submitted clip's lifecycle (the `clips_status_check` constraint).
 *
 * `under_review` and `deferred` are reachable only once Phase 5's admin queue
 * exists, but they are declared now so a status pill can never fall through to
 * an "unknown" branch when the first review happens.
 */
export type ClipStatus = 'pending' | 'under_review' | 'deferred' | 'approved' | 'rejected' | 'lapsed'
/** A `clip_reviews.action`, the append-only verification trail. */
export type ClipReviewAction =
  | 'claim'
  | 'release'
  | 'set_views'
  | 'approve'
  | 'reject'
  | 'defer'
  | 'lapse'
/**
 * A reviewer's answer to one triage checklist item (Phase 5).
 *
 * `na` is not a dodge: a check like "code in caption" can be genuinely
 * unjudgeable for a platform that has no captions, and forcing a yes/no there
 * would put a wrong answer into a review record.
 */
export type ClipChecklistValue = 'yes' | 'no' | 'na'
/**
 * Server-derived summary of a stored triage checklist (`clips_checklist_outcome_check`).
 *
 * The database computes this from the checklist object; the client never sends
 * one. `passed` means every expected item was answered, which is NOT an approval
 * - approval is Phase 7 and carries its own eight-boolean verification object.
 */
export type ClipChecklistOutcome = 'not_reviewed' | 'failed' | 'passed' | 'partial'
/**
 * The fixed item ids of a triage checklist: four platform-independent checks
 * plus one per platform the campaign accepts, named `platform_<platform>`.
 *
 * These strings are shared with `clip_checklist_is_valid()` in the database,
 * which rejects any object containing a key outside this set for the campaign's
 * platforms, so the two must not drift.
 */
export type ClipChecklistItem =
  | 'no_watermark'
  | 'code_in_caption'
  | 'publicly_visible'
  | 'content_quality'
  | 'platform_instagram'
  | 'platform_youtube'
  | 'platform_tiktok'
/** A triage checklist: one answer per item, possibly partial. */
/**
 * A creator's membership of one campaign (`clip_campaign_participants.status`).
 *
 * Mirrors the `clip_participants_status_check` constraint exactly: `stopped` and
 * `removed_by_admin` are decisions, while `completed` means the creator finished
 * out their clips rather than being removed from the campaign.
 */
export type ClipParticipationStatus = 'active' | 'stopped' | 'removed_by_admin' | 'completed'

export type ClipChecklist = Partial<Record<ClipChecklistItem, ClipChecklistValue>>
/**
 * The eleven reasons a clip can be rejected.
 *
 * This is the vocabulary of `clips_rejection_reason_check` and
 * `clip_reviews_rejection_reason_check`, which both mirror
 * docs/clippingfeature.md 9.4. It is declared as a closed union so the reject
 * form cannot offer, and the trail cannot render, a reason the database would
 * refuse.
 */
export type ClipRejectionReason =
  | 'content_mismatch'
  | 'wrong_platform'
  | 'code_missing'
  | 'code_mismatch'
  | 'ownership_mismatch'
  | 'requirements_not_met'
  | 'invalid_link'
  | 'duplicate_submission'
  | 'views_not_verifiable'
  | 'low_quality'
  | 'unrelated_content'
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
  clip_default_rate_per_1k_views: number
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
  | { kind: 'badges'; visible: boolean; badges: StorefrontBadgeId[] }
  | { kind: 'categories'; visible: boolean }
  | { kind: 'products'; visible: boolean }
  | { kind: 'sessions'; visible: boolean }
  | { kind: 'testimonials'; visible: boolean; showArrows?: boolean; showAll?: boolean }
  | { kind: 'custom_card'; visible: boolean; card: CustomCardContent }
  | { kind: 'text'; visible: boolean; text: TextContent }
  | { kind: 'button'; visible: boolean; button: ButtonContent }
  | { kind: 'testimonial_cta'; visible: boolean; cta: TextContent }
  | { kind: 'faq'; visible: boolean }
  | { kind: 'footer'; visible: boolean }

/**
 * A selectable storefront badge. Badges are a small, fixed catalogue of
 * artwork (the Featured / Bestseller PNGs) rather than free-form text chips:
 * creators pick which ones to show beside their name.
 */
export type StorefrontBadgeId = 'featured' | 'bestseller'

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
  radius: 'sm' | 'md' | 'lg' | 'xl' | 'full'
  shadow: 'none' | 'sm' | 'md' | 'lg'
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
  /** Presentation-only original price (fixed-price products only). */
  compare_at_price: number | null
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
  /** Presentation-only original price (fixed-price products only). */
  compare_at_price: number | null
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
  /** Phase 7: for `clip_reward` rows, the views the reward was priced on and
   *  the lock state of the money; null for every other type. */
  reward_views: number | null
  reward_status: string | null
  total_count: number
}

export interface Paged<T> {
  rows: T[]
  total: number
}

// ---------------------------------------------------------------------------
// Page Customizer — per-entity (Digital Product / Session) page design.
//
// This is a SEPARATE system from the creator storefront (StorefrontConfig /
// ComponentKind above). A page customization belongs to exactly one entity
// (a product or a session) and changes only presentation: section layout,
// ordering, visibility, design tokens and one optional cover asset. It never
// stores authoritative price, availability, status or entitlement data.
// ---------------------------------------------------------------------------

/** Which owning entity a page customization belongs to. */
export type PageEntityType = 'product' | 'session'

/** Section types offered on a Digital Product page. */
export type ProductSectionType =
  | 'cover'
  | 'title'
  | 'price'
  | 'description'
  | 'whats_included'
  | 'what_you_learn'
  | 'audience'
  | 'creator'
  | 'faq'
  | 'support'
  | 'related'
  | 'cta'
  | 'custom_text'
  | 'custom_card'

/** Section types offered on a 1:1 Session page. */
export type SessionSectionType =
  | 'cover'
  | 'title'
  | 'price'
  | 'description'
  | 'agenda'
  | 'schedule'
  | 'delivery_format'
  | 'audience'
  | 'creator'
  | 'faq'
  | 'support'
  | 'related'
  | 'cta'
  | 'custom_text'
  | 'custom_card'

export type PageSectionType = ProductSectionType | SessionSectionType

/**
 * Creator-authored settings for one section. Every field is optional; the
 * validator clamps lengths and drops unknown values, so a stored section can
 * never carry a value the renderer cannot understand.
 */
export interface PageSectionSettings {
  content?: string
  align?: 'left' | 'center' | 'right'
  heading?: string
  items?: string[]
  title?: string
  description?: string
  linkLabel?: string | null
  linkUrl?: string | null
  height?: 'compact' | 'standard' | 'tall'
  showTitle?: boolean
  label?: string
  note?: string
}

export interface PageSection {
  id: string
  type: PageSectionType
  visible: boolean
  settings: PageSectionSettings
}

/**
 * The design tokens a creator can tune for one page. All values are enum-like
 * on purpose: there is no free-form CSS, so an injected value can never escape
 * the token whitelist (contrast + clone-safety).
 */
export interface PageDesignTokens {
  pageBackground: string
  surface: string
  primary: string
  secondary: string
  accent: string
  text: string
  muted: string
  fontFamily: string
  headingWeight: '600' | '700' | '800'
  bodyWeight: '400' | '500'
  headingScale: 'sm' | 'md' | 'lg'
  bodyScale: 'sm' | 'md' | 'lg'
  contentWidth: 'narrow' | 'standard' | 'wide'
  sectionSpacing: 'compact' | 'standard' | 'relaxed'
  radius: 'none' | 'sm' | 'md' | 'lg' | 'full'
  border: 'none' | 'subtle' | 'strong'
  buttonStyle: 'solid' | 'outline' | 'soft'
  buttonSize: 'sm' | 'md' | 'lg'
  buttonRadius: 'sm' | 'md' | 'lg' | 'full'
  buttonAlign: 'left' | 'center' | 'right'
  imageRadius: 'none' | 'sm' | 'md' | 'lg' | 'full'
  imageLayout: 'cover' | 'contain'
  sectionAlign: 'left' | 'center'
  cardLayout: 'elevated' | 'outlined' | 'flat'
}

/**
 * The animated hero backgrounds a creator can choose for a page. `'bars'` is
 * the platform default (the gradient-bar hero); the remaining ten are the
 * Animated Background Library. Every id maps to a fixed CSS effect — a stored
 * config can never carry arbitrary CSS/HTML/JS.
 */
export type PageAnimationPreset =
  | 'bars'
  | 'diagonal-grid-wipe'
  | 'radial-halftone'
  | 'concentric-dot-waves'
  | 'diagonal-crosshatch'
  | 'moving-circles'
  | 'rotating-checker'
  | 'radial-checker-reveal'
  | 'diagonal-stripe-flow'
  | 'radial-sunburst'
  | 'diamond-grid'

/** How strongly the animated background reads against the hero. */
export type PageAnimationIntensity = 'subtle' | 'standard' | 'bold'

/**
 * The animation choice for one page. Decorative only: it never affects layout,
 * price or availability, and is always rendered behind the header content.
 */
export interface PageAnimationSetting {
  preset: PageAnimationPreset
  enabled: boolean
  intensity: PageAnimationIntensity
}

/** The full draft/published payload for one page. */
export interface PageCustomizationConfig {
  schemaVersion: number
  design: PageDesignTokens
  sections: PageSection[]
  /** Hero animated background (behind the back link + creator header). */
  animation: PageAnimationSetting
  /** Custom cover override; null falls back to the entity's own image. */
  cover: { url: string | null }
}

/** One row of `page_customizations` (owner view). */
export interface PageCustomization {
  id: string
  owner_id: string
  entity_type: PageEntityType
  entity_id: string
  schema_version: number
  draft_config: PageCustomizationConfig | null
  published_config: PageCustomizationConfig | null
  draft_version: number
  published_version: number
  status: 'draft' | 'published'
  published_at: string | null
  created_at: string
  updated_at: string
}

/** Lightweight row used by the customizer home/list. */
export interface PageCustomizationSummary {
  entity_type: PageEntityType
  entity_id: string
  status: 'draft' | 'published'
  has_draft: boolean
  updated_at: string
  published_at: string | null
}

/** A published config as read through the public view. */
export interface PublishedPageCustomization {
  entity_type: PageEntityType
  entity_id: string
  published_config: PageCustomizationConfig
  published_version: number
  updated_at: string
}
export type SupportTicketStatus = 'new' | 'open' | 'in_progress' | 'waiting_for_support' | 'waiting_for_creator' | 'resolved' | 'closed'
export type SupportPriority = 'low' | 'normal' | 'high' | 'urgent'
export type SupportMessageType = 'public' | 'internal_note' | 'system_event'
export type SupportSenderRole = 'creator' | 'admin' | 'system'

export interface SupportCategory {
  id: string
  name: string
  description: string | null
  icon: string | null
  is_active: boolean
  display_order: number
  created_at: string
  updated_at: string
}

export interface SupportSuggestedQuestion {
  id: string
  category_id: string
  question: string
  suggested_subject: string | null
  suggested_message: string | null
  display_order: number
  is_active: boolean
  created_at: string
}

export interface SupportTicket {
  id: string
  ticket_number: string
  creator_id: string
  category_id: string | null
  subject: string
  description: string
  status: SupportTicketStatus
  priority: SupportPriority
  assigned_agent_id: string | null
  assigned_team_id: string | null
  related_ticket_id: string | null
  related_order_id: string | null
  related_transaction_id: string | null
  last_message_at: string | null
  first_response_at: string | null
  resolved_at: string | null
  closed_at: string | null
  sla_due_at: string | null
  is_spam: boolean | null
  is_merged: boolean | null
  merged_into_id: string | null
  created_at: string
  updated_at: string
  deleted_at: string | null
  support_categories?: SupportCategory | null
}

export interface SupportTicketEvent {
  id: string
  ticket_id: string
  actor_id: string | null
  action: string
  details: Record<string, unknown>
  created_at: string
}

export interface SupportMessage {
  id: string
  ticket_id: string
  sender_id: string
  sender_role: SupportSenderRole | null
  message_type: SupportMessageType
  body: string
  client_message_id: string | null
  edited_at: string | null
  deleted_at: string | null
  created_at: string
  updated_at: string
  sender?: Pick<Profile, 'id' | 'name' | 'username' | 'avatar_url'> | null
}

export interface SupportAttachment {
  id: string
  ticket_id: string
  message_id: string | null
  uploaded_by: string
  storage_path: string
  original_filename: string
  mime_type: string
  file_size: number
  created_at: string
  deleted_at: string | null
}

export interface SupportTicketReadState {
  id: string
  ticket_id: string
  user_id: string
  last_read_at: string
}

export interface SupportMacro {
  id: string
  name: string
  content: string
  category: string | null
  is_active: boolean
  display_order: number
  created_by: string | null
  created_at: string
  updated_at: string
}

export interface SupportFaqArticle {
  id: string
  question: string
  answer: string
  category: string | null
  is_published: boolean
  display_order: number
  created_at: string
  updated_at: string
}

export interface SupportSettings {
  id: number
  allow_new_tickets: boolean
  default_priority: SupportPriority
  attachment_max_size_mb: number
  attachment_allowed_types: string[]
  require_email_verification: boolean
  creator_can_reopen: boolean
  auto_close_resolved_days: number
  created_at: string
  updated_at: string
}
