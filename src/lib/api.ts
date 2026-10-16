import { supabase } from './supabase'
import { STORAGE_BUCKETS, SUPPORT_LIMITS } from './constants'
import type {
  BalanceSummary,
  Booking,
  CheckoutIntent,
  CheckoutItemSummary,
  CreatorStorefront,
  DeliveryInfo,
  EnrichedBooking,
  EnrichedOrder,
  FaqItem,
  LedgerEntry,
  Order,
  PageCustomization,
  PageCustomizationConfig,
  PageCustomizationSummary,
  PageEntityType,
  Paged,
  PlatformSettings,
  Product,
  Profile,
  PublicStorefront,
  PublishedPageCustomization,
  Session,
  SessionSlot,
  StorefrontConfig,
  StorefrontFaqItem,
  StorefrontProduct,
  StorefrontProfile,
  StorefrontSession,
  StorefrontStats,
  StorefrontTestimonial,
  SupportAttachment,
  SupportCategory,
  SupportFaqArticle,
  SupportMessage,
  SupportSettings,
  SupportSuggestedQuestion,
  SupportTicket,
  SupportTicketReadState,
  Testimonial,
  TransactionRow,
  VerifiedPayment,
  Withdrawal,
} from './types'

// ---------------------------------------------------------------------------
// Profiles
// ---------------------------------------------------------------------------
// Profiles are column-granted to API roles (admin PIN columns are sealed), so
// `select('*')` is not permitted. Always select this explicit allow-list.
export const PROFILE_COLUMNS =
  'id, email, name, username, avatar_url, bio, social_links, phone, terms_accepted_at, payout_details, role, is_suspended, storefront_visible, created_at, updated_at'

// ---------------------------------------------------------------------------
// Catalogue pricing columns
// ---------------------------------------------------------------------------
// These allow-lists are shared so the storefront, the builder preview and the
// checkout page can never disagree about which pricing fields they read. Every
// explicit `.select(...)` that returns a product/session for display or
// checkout must include the full pricing group.

/** Products, minus delivery-only columns the storefront never shows. */
const STOREFRONT_PRODUCT_COLUMNS =
  'id, creator_id, title, description, price, pricing_type, minimum_price, suggested_price, compare_at_price, thumbnail_url, status, is_featured, is_bestseller, created_at'

/** Sessions, minus the slot list which is fetched separately. */
const STOREFRONT_SESSION_COLUMNS =
  'id, creator_id, title, description, duration_minutes, price, pricing_type, minimum_price, suggested_price, status, is_featured, is_bestseller, created_at'

/** Checkout needs the pricing fields to render the amount picker. */
const CHECKOUT_PRODUCT_COLUMNS = 'id, creator_id, title, price, pricing_type, minimum_price, suggested_price, thumbnail_url, status'
const CHECKOUT_SESSION_COLUMNS = 'id, creator_id, title, price, pricing_type, minimum_price, suggested_price, status'

export async function fetchProfile(userId: string): Promise<Profile> {
  const { data, error } = await supabase.from('profiles').select(PROFILE_COLUMNS).eq('id', userId).single()
  if (error) throw error
  return data
}

export async function updateProfile(userId: string, patch: Partial<Profile>): Promise<Profile> {
  const { data, error } = await supabase.from('profiles').update(patch).eq('id', userId).select(PROFILE_COLUMNS).single()
  if (error) throw error
  return data
}

// ---------------------------------------------------------------------------
// Storefront (public)
// ---------------------------------------------------------------------------
export async function fetchStorefrontProfile(username: string): Promise<StorefrontProfile | null> {
  const { data, error } = await supabase
    .from('profile_storefront')
    .select('id, username, name, avatar_url, bio, social_links, storefront_visible')
    .eq('username', username.toLowerCase())
    .maybeSingle()
  if (error) throw error
  return data
}

export async function fetchPublishedStorefrontConfig(
  creatorId: string,
): Promise<StorefrontConfig | null> {
  const { data, error } = await supabase
    .from('creator_storefront_public')
    .select('config')
    .eq('creator_id', creatorId)
    .maybeSingle()
  if (error) throw error
  return (data?.config as StorefrontConfig | undefined) ?? null
}

export async function fetchPublishedProductsByCreator(
  creatorId: string,
): Promise<StorefrontProduct[]> {
  const { data, error } = await supabase
    .from('products')
    .select(STOREFRONT_PRODUCT_COLUMNS)
    .eq('status', 'published')
    .eq('creator_id', creatorId)
    .order('created_at', { ascending: false })
  if (error) throw error
  return (data ?? []) as StorefrontProduct[]
}

export async function fetchActiveSessionsByCreator(
  creatorId: string,
): Promise<StorefrontSession[]> {
  const { data, error } = await supabase
    .from('sessions')
    .select(STOREFRONT_SESSION_COLUMNS)
    .eq('status', 'active')
    .eq('creator_id', creatorId)
    .order('created_at', { ascending: false })
  if (error) throw error
  return (data ?? []) as StorefrontSession[]
}

/**
 * Resolves a public storefront by username in one atomic payload: the visible
 * profile, its *published* appearance config (or null for defaults), and the
 * live published products / active sessions. Returns null when the username
 * does not resolve (unknown, non-creator or suspended).
 */
export async function fetchStorefront(username: string): Promise<PublicStorefront | null> {
  const profile = await fetchStorefrontProfile(username)
  if (!profile) return null
  const [config, products, sessions, testimonials, faq, stats] = await Promise.all([
    fetchPublishedStorefrontConfig(profile.id),
    fetchPublishedProductsByCreator(profile.id),
    fetchActiveSessionsByCreator(profile.id),
    fetchPublishedTestimonialsByCreator(profile.id),
    fetchPublishedFaqByCreator(profile.id),
    fetchStorefrontStats(profile.id),
  ])
  return {
    profile,
    config,
    products,
    sessions,
    testimonials,
    faq,
    stats: stats ?? deriveStorefrontStats(testimonials, null),
  }
}

/** Bookings count comes from a security-definer aggregate RPC (no anon RLS on bookings/orders). */
export async function fetchStorefrontStats(creatorId: string): Promise<StorefrontStats | null> {
  const { data, error } = await supabase.rpc('storefront_stats', { p_creator_id: creatorId })
  if (error) return null
  const result = data as StorefrontStats | null
  if (result && result.testimonials_count > 0) return result
  return null
}

export function deriveStorefrontStats(
  testimonials: StorefrontTestimonial[],
  bookingsCount: number | null,
): StorefrontStats {
  const rated = testimonials.filter((t) => t.rating != null)
  const sum = rated.reduce((acc, t) => acc + (t.rating ?? 0), 0)
  return {
    rating_avg: rated.length > 0 ? Math.round((sum / rated.length) * 10) / 10 : null,
    rating_count: rated.length,
    testimonials_count: testimonials.length,
    bookings_count: bookingsCount,
  }
}

export async function fetchStorefrontHeader(
  username: string,
): Promise<{ profile: StorefrontProfile; config: StorefrontConfig | null } | null> {
  const profile = await fetchStorefrontProfile(username)
  if (!profile) return null
  const config = await fetchPublishedStorefrontConfig(profile.id)
  return { profile, config }
}

export async function fetchProductForStorefront(
  creatorId: string,
  productId: string,
): Promise<StorefrontProduct | null> {
  const { data, error } = await supabase
    .from('products')
    .select(STOREFRONT_PRODUCT_COLUMNS)
    .eq('id', productId)
    .eq('creator_id', creatorId)
    .eq('status', 'published')
    .maybeSingle()
  if (error) throw error
  return (data as StorefrontProduct | null) ?? null
}

export async function fetchSessionForStorefront(
  creatorId: string,
  sessionId: string,
): Promise<StorefrontSession | null> {
  const { data, error } = await supabase
    .from('sessions')
    .select(STOREFRONT_SESSION_COLUMNS)
    .eq('id', sessionId)
    .eq('creator_id', creatorId)
    .eq('status', 'active')
    .maybeSingle()
  if (error) throw error
  return (data as StorefrontSession | null) ?? null
}

export async function fetchAvailableSlots(sessionId: string): Promise<SessionSlot[]> {
  const { data, error } = await supabase
    .from('session_slots')
    .select('*')
    .eq('session_id', sessionId)
    .eq('status', 'available')
    .gt('start_time', new Date().toISOString())
    .order('start_time', { ascending: true })
  if (error) throw error
  return data ?? []
}

// ---------------------------------------------------------------------------
// Storefront (owner config)
// ---------------------------------------------------------------------------
export async function fetchMyStorefront(userId: string): Promise<CreatorStorefront | null> {
  const { data, error } = await supabase
    .from('creator_storefront')
    .select('*')
    .eq('creator_id', userId)
    .maybeSingle()
  if (error) throw error
  return data
}

export async function saveStorefront(
  input: { config: StorefrontConfig; publish: boolean },
): Promise<CreatorStorefront> {
  const { data, error } = await supabase.functions.invoke('save-storefront', { body: input })

  if (error) {
    let message =
      'Could not save storefront. Please check that the save-storefront function is deployed and up to date, then try again.'
    try {
      const body = await (error as { context: { json(): Promise<{ error?: string }> } }).context.json()
      if (body?.error) message = body.error
    } catch {
      // fall through to the default message
    }
    throw new Error(message)
  }

  const result = data as { ok?: boolean; data?: CreatorStorefront; error?: string; errors?: string[] } | null
  if (!result || typeof result !== 'object') throw new Error('Could not save storefront.')
  if (result.ok === false) throw new Error(result.error ?? result.errors?.[0] ?? 'Could not save storefront.')
  if (!result.data) throw new Error('Could not save storefront.')
  return result.data
}

// ---------------------------------------------------------------------------
// Testimonials (owner CRUD + public read) — Stitch carousel source
// ---------------------------------------------------------------------------
export async function fetchMyTestimonials(creatorId: string): Promise<Testimonial[]> {
  const { data, error } = await supabase
    .from('testimonials')
    .select('*')
    .eq('creator_id', creatorId)
    .order('position', { ascending: true })
  if (error) throw error
  return (data ?? []) as Testimonial[]
}

export async function createTestimonial(
  creatorId: string,
  input: Partial<Testimonial>,
): Promise<Testimonial> {
  const { data, error } = await supabase
    .from('testimonials')
    .insert({ creator_id: creatorId, is_published: true, ...input })
    .select('*')
    .single()
  if (error) throw error
  return data
}

export async function updateTestimonial(id: string, patch: Partial<Testimonial>): Promise<Testimonial> {
  const { data, error } = await supabase
    .from('testimonials')
    .update(patch)
    .eq('id', id)
    .select('*')
    .single()
  if (error) throw error
  return data
}

export async function deleteTestimonial(id: string): Promise<void> {
  const { error } = await supabase.from('testimonials').delete().eq('id', id)
  if (error) throw error
}

/** Reorders testimonials; `ids` is the full creator-scoped order (position). */
export async function reorderTestimonials(creatorId: string, ids: string[]): Promise<void> {
  const rows = ids.map((id, position) => ({ id, creator_id: creatorId, position }))
  const { error } = await supabase.from('testimonials').upsert(rows, {
    ignoreDuplicates: false,
  })
  if (error) throw error
}

/** Public carousel — only published testimonials of a publicly-visible creator (RLS-driven). */
export async function fetchPublishedTestimonialsByCreator(
  creatorId: string,
): Promise<StorefrontTestimonial[]> {
  const { data, error } = await supabase
    .from('testimonials')
    .select('id, creator_id, customer_name, customer_designation, content, rating, is_pinned, position, created_at')
    .eq('creator_id', creatorId)
    .eq('is_published', true)
    .order('is_pinned', { ascending: false })
    .order('position', { ascending: true })
  if (error) throw error
  return (data ?? []) as StorefrontTestimonial[]
}

// ---------------------------------------------------------------------------
// FAQ items (owner CRUD + public read) — phase 0009 datastore
// ---------------------------------------------------------------------------
export async function fetchMyFaqItems(creatorId: string): Promise<FaqItem[]> {
  const { data, error } = await supabase
    .from('faq_items')
    .select('*')
    .eq('creator_id', creatorId)
    .order('position', { ascending: true })
  if (error) throw error
  return (data ?? []) as FaqItem[]
}

export async function createFaqItem(creatorId: string, input: Partial<FaqItem>): Promise<FaqItem> {
  const { data, error } = await supabase
    .from('faq_items')
    .insert({ creator_id: creatorId, ...input })
    .select('*')
    .single()
  if (error) throw error
  return data as FaqItem
}

export async function updateFaqItem(id: string, patch: Partial<FaqItem>): Promise<FaqItem> {
  const { data, error } = await supabase.from('faq_items').update(patch).eq('id', id).select('*').single()
  if (error) throw error
  return data as FaqItem
}

export async function deleteFaqItem(id: string): Promise<void> {
  const { error } = await supabase.from('faq_items').delete().eq('id', id)
  if (error) throw error
}

/** Reorders FAQ items; `ids` is the full creator-scoped order (position). */
export async function reorderFaqItems(creatorId: string, ids: string[]): Promise<void> {
  const rows = ids.map((id, position) => ({ id, creator_id: creatorId, position }))
  const { error } = await supabase.from('faq_items').upsert(rows, { ignoreDuplicates: false })
  if (error) throw error
}

/** Public FAQ — only published items of a publicly-visible creator (RLS-driven). */
export async function fetchPublishedFaqByCreator(creatorId: string): Promise<StorefrontFaqItem[]> {
  const { data, error } = await supabase
    .from('faq_items')
    .select('id, question, answer, position')
    .eq('creator_id', creatorId)
    .eq('is_published', true)
    .order('position', { ascending: true })
  if (error) throw error
  return (data ?? []) as StorefrontFaqItem[]
}

// ---------------------------------------------------------------------------
// Products (owner)
// ---------------------------------------------------------------------------
export async function fetchMyProducts(userId: string): Promise<Product[]> {
  const { data, error } = await supabase
    .from('products')
    .select('*')
    .eq('creator_id', userId)
    .order('created_at', { ascending: false })
  if (error) throw error
  return data ?? []
}

export async function fetchProduct(id: string, userId: string): Promise<Product | null> {
  const { data, error } = await supabase.from('products').select('*').eq('id', id).eq('creator_id', userId).maybeSingle()
  if (error) throw error
  return data
}

export async function createProduct(input: Partial<Product>): Promise<Product> {
  const { data, error } = await supabase.from('products').insert(input).select('*').single()
  if (error) throw error
  return data
}

export async function updateProduct(id: string, patch: Partial<Product>): Promise<Product> {
  const { data, error } = await supabase.from('products').update(patch).eq('id', id).select('*').single()
  if (error) throw error
  return data
}

export interface MerchTagPatch {
  is_featured?: boolean
  is_bestseller?: boolean
}

export type MerchTagKey = keyof MerchTagPatch

export interface TagToggleInput<T> {
  item: T
  tag: MerchTagKey
  on: boolean
}

/**
 * Builds a writeable patch containing ONLY the marketing-tag flags. Tag toggles
 * must never be able to overwrite other product/session fields, so every tag
 * mutation funnels through this whitelist before touching the database.
 */
export function onlyTagPatch(tags: MerchTagPatch): Partial<Product> | Partial<Session> {
  const patch: MerchTagPatch = {}
  if (typeof tags.is_featured === 'boolean') patch.is_featured = tags.is_featured
  if (typeof tags.is_bestseller === 'boolean') patch.is_bestseller = tags.is_bestseller
  return patch
}

export async function deleteProduct(id: string): Promise<void> {
  const { error } = await supabase.from('products').delete().eq('id', id)
  if (error) throw error
}

// ---------------------------------------------------------------------------
// Sessions (owner)
// ---------------------------------------------------------------------------
export async function fetchMySessions(userId: string): Promise<Session[]> {
  const { data, error } = await supabase
    .from('sessions')
    .select('*')
    .eq('creator_id', userId)
    .order('created_at', { ascending: false })
  if (error) throw error
  return data ?? []
}

export async function fetchSession(id: string, userId: string): Promise<Session | null> {
  const { data, error } = await supabase.from('sessions').select('*').eq('id', id).eq('creator_id', userId).maybeSingle()
  if (error) throw error
  return data
}

export async function createSession(input: Partial<Session>): Promise<Session> {
  const { data, error } = await supabase.from('sessions').insert(input).select('*').single()
  if (error) throw error
  return data
}

export async function updateSession(id: string, patch: Partial<Session>): Promise<Session> {
  const { data, error } = await supabase.from('sessions').update(patch).eq('id', id).select('*').single()
  if (error) throw error
  return data
}

export async function deleteSession(id: string): Promise<void> {
  const { error } = await supabase.from('sessions').delete().eq('id', id)
  if (error) throw error
}

// ---------------------------------------------------------------------------
// Session slots (owner)
// ---------------------------------------------------------------------------
export async function fetchSessionSlots(sessionId: string): Promise<SessionSlot[]> {
  const { data, error } = await supabase
    .from('session_slots')
    .select('*')
    .eq('session_id', sessionId)
    .order('start_time', { ascending: true })
  if (error) throw error
  return data ?? []
}

export async function createSlots(sessionId: string, starts: { start_time: string; end_time: string }[]): Promise<void> {
  const rows = starts.map((s) => ({ session_id: sessionId, ...s, status: 'available' }))
  const { error } = await supabase.from('session_slots').insert(rows)
  if (error) throw error
}

export async function cancelSlot(slotId: string): Promise<void> {
  const { error } = await supabase.from('session_slots').update({ status: 'cancelled' }).eq('id', slotId)
  if (error) throw error
}

export async function updateSlot(
  slotId: string,
  patch: Partial<Pick<SessionSlot, 'status' | 'start_time' | 'end_time'>>,
): Promise<void> {
  const { error } = await supabase.from('session_slots').update(patch).eq('id', slotId)
  if (error) throw error
}

export async function deleteSlot(slotId: string): Promise<void> {
  const { error } = await supabase.from('session_slots').delete().eq('id', slotId)
  if (error) throw error
}

// ---------------------------------------------------------------------------
// Delete guards (referential integrity: never orphan live purchase history)
// ---------------------------------------------------------------------------
export async function countPaidOrdersForProduct(productId: string): Promise<number> {
  const { count, error } = await supabase
    .from('orders')
    .select('id', { count: 'exact', head: true })
    .eq('product_id', productId)
    .in('status', ['paid', 'refunded'])
  if (error) throw error
  return count ?? 0
}

export async function countActiveBookingsForSession(sessionId: string): Promise<number> {
  const { count, error } = await supabase
    .from('bookings')
    .select('id', { count: 'exact', head: true })
    .eq('session_id', sessionId)
    .in('status', ['confirmed', 'completed'])
  if (error) throw error
  return count ?? 0
}

// ---------------------------------------------------------------------------
// Dashboard overview (all values derived from real tables; zero-safe)
// ---------------------------------------------------------------------------
export interface CreatorOverview {
  availableBalance: number
  totalEarnings: number
  productSales: number
  sessionBookings: number
  recentOrders: Order[]
  recentBookings: Booking[]
  recentLedger: LedgerEntry[]
}

export async function fetchCreatorOverview(userId: string, recentLimit = 5): Promise<CreatorOverview> {
  const [ledger, orders, bookings] = await Promise.all([
    supabase
      .from('ledger_entries')
      .select('*')
      .eq('creator_id', userId)
      .order('created_at', { ascending: false }),
    supabase
      .from('orders')
      .select('*')
      .eq('seller_creator_id', userId)
      .order('created_at', { ascending: false }),
    supabase
      .from('bookings')
      .select('*')
      .eq('seller_creator_id', userId)
      .order('created_at', { ascending: false }),
  ])
  if (ledger.error) throw ledger.error
  if (orders.error) throw orders.error
  if (bookings.error) throw bookings.error

  const ledgerRows = (ledger.data ?? []) as LedgerEntry[]
  const orderRows = (orders.data ?? []) as Order[]
  const bookingRows = (bookings.data ?? []) as Booking[]

  const availableBalance = ledgerRows.reduce((sum, entry) => sum + Number(entry.amount ?? 0), 0)
  const totalEarnings = ledgerRows
    .filter((entry) => entry.type === 'sale')
    .reduce((sum, entry) => sum + Number(entry.amount ?? 0), 0)
  const productSales = orderRows.filter((order) => order.status === 'paid').length
  const sessionBookings = bookingRows.filter(
    (booking) => booking.status === 'confirmed' || booking.status === 'completed',
  ).length

  return {
    availableBalance,
    totalEarnings,
    productSales,
    sessionBookings,
    recentOrders: orderRows.slice(0, recentLimit),
    recentBookings: bookingRows.slice(0, recentLimit),
    recentLedger: ledgerRows.slice(0, recentLimit),
  }
}

// ---------------------------------------------------------------------------
// Ledger / payments (owner)
// ---------------------------------------------------------------------------
export async function fetchWithdrawals(userId: string): Promise<Withdrawal[]> {
  const { data, error } = await supabase
    .from('withdrawals')
    .select('*')
    .eq('creator_id', userId)
    .order('created_at', { ascending: false })
  if (error) throw error
  return data ?? []
}

// ---------------------------------------------------------------------------
// Phase 7 — Financial engine (server-derived balance, ledger history, enriched
// orders/bookings). All reads go through guarded SECURITY DEFINER RPCs so a
// creator can only ever see their own financial universe.
// ---------------------------------------------------------------------------
export const PAGE_SIZE = 20

export type OrderRole = 'seller' | 'buyer'
export type BookingScope = 'all' | 'upcoming' | 'past'

function friendlyRpcError(error: { message?: string; code?: string }): Error {
  const message = error.message ?? ''
  if (message.includes('not_authorized')) return new Error('You don’t have access to this information.')
  if (message.includes('invalid_state')) return new Error('That booking can’t be completed right now.')
  if (message.includes('too_early')) return new Error('You can complete this booking once its session time has started.')
  if (message.includes('booking_not_found')) return new Error('That booking no longer exists.')
  return new Error('We couldn’t load this right now. Please try again.')
}

export async function fetchCreatorBalanceSummary(userId: string): Promise<BalanceSummary> {
  const { data, error } = await supabase.rpc('creator_balance_summary', { p_creator: userId })
  if (error) throw friendlyRpcError(error)
  const fallback: BalanceSummary = {
    available: 0,
    pending: 0,
    total_earned: 0,
    invariant_ok: true,
    currency: 'INR',
  }
  return (data as BalanceSummary | null) ?? fallback
}

export async function fetchCreatorTransactions(
  userId: string,
  page = 0,
  pageSize = PAGE_SIZE,
): Promise<Paged<TransactionRow>> {
  const { data, error } = await supabase.rpc('creator_transactions', {
    p_creator: userId,
    p_limit: pageSize,
    p_offset: page * pageSize,
  })
  if (error) throw friendlyRpcError(error)
  const rows = (data ?? []) as TransactionRow[]
  return { rows, total: Number(rows[0]?.total_count ?? 0) }
}

export async function fetchCreatorOrders(
  userId: string,
  options: { role?: OrderRole; status?: string | null; page?: number; pageSize?: number } = {},
): Promise<Paged<EnrichedOrder>> {
  const { role = 'seller', status = null, page = 0, pageSize = PAGE_SIZE } = options
  const { data, error } = await supabase.rpc('creator_orders', {
    p_creator: userId,
    p_role: role,
    p_status: status,
    p_limit: pageSize,
    p_offset: page * pageSize,
  })
  if (error) throw friendlyRpcError(error)
  const rows = (data ?? []) as EnrichedOrder[]
  return { rows, total: Number(rows[0]?.total_count ?? 0) }
}

export async function fetchCreatorBookings(
  userId: string,
  options: {
    role?: OrderRole
    status?: string | null
    scope?: BookingScope
    page?: number
    pageSize?: number
  } = {},
): Promise<Paged<EnrichedBooking>> {
  const { role = 'seller', status = null, scope = 'all', page = 0, pageSize = PAGE_SIZE } = options
  const { data, error } = await supabase.rpc('creator_bookings', {
    p_creator: userId,
    p_role: role,
    p_status: status,
    p_scope: scope,
    p_limit: pageSize,
    p_offset: page * pageSize,
  })
  if (error) throw friendlyRpcError(error)
  const rows = (data ?? []) as EnrichedBooking[]
  return { rows, total: Number(rows[0]?.total_count ?? 0) }
}

export async function completeBooking(bookingId: string): Promise<void> {
  const { data, error } = await supabase.rpc('complete_booking', { p_booking_id: bookingId })
  if (error) throw friendlyRpcError(error)
  const result = data as { ok: boolean; error?: string } | null
  if (!result?.ok) throw friendlyRpcError({ message: result?.error })
}

// ---------------------------------------------------------------------------
// Platform settings
// ---------------------------------------------------------------------------
export async function fetchPlatformSettings(): Promise<PlatformSettings> {
  const { data, error } = await supabase.from('platform_settings').select('*').eq('id', 1).single()
  if (error) throw error
  return data
}

// ---------------------------------------------------------------------------
// Storage
// ---------------------------------------------------------------------------
export async function uploadPublicFile(
  bucket: 'avatars' | 'product-thumbnails' | 'storefront-images' | 'clip-banners',
  userId: string,
  file: File,
): Promise<string> {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? 'jpg'
  const path = `${userId}/${Date.now()}-${Math.random().toString(36).slice(2, 10)}.${ext}`
  const { error } = await supabase.storage.from(bucket).upload(path, file, { upsert: false })
  if (error) throw error
  const { data } = supabase.storage.from(bucket).getPublicUrl(path)
  return data.publicUrl
}

export async function uploadProductFile(userId: string, file: File): Promise<string> {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? 'bin'
  const path = `${userId}/${Date.now()}-${Math.random().toString(36).slice(2, 10)}.${ext}`
  const { error } = await supabase.storage.from('product-files').upload(path, file, { upsert: false })
  if (error) throw error
  return path
}

export async function removeStorageObject(bucket: string, path: string): Promise<void> {
  if (!path) return
  await supabase.storage.from(bucket).remove([path])
}

export async function getProductFileSignedUrl(path: string, seconds = 900): Promise<string | null> {
  const { data, error } = await supabase.storage.from('product-files').createSignedUrl(path, seconds)
  if (error) throw error
  return data?.signedUrl ?? null
}

export function publicPathFromUrl(bucket: string, url: string | null | undefined): string | null {
  if (!url) return null
  const marker = `/storage/v1/object/public/${bucket}/`
  const index = url.indexOf(marker)
  if (index < 0) return null
  return url.slice(index + marker.length)
}

export async function removePublicUrlObject(bucket: string, url: string | null | undefined): Promise<void> {
  const path = publicPathFromUrl(bucket, url)
  if (!path) return
  const { error } = await supabase.storage.from(bucket).remove([path])
  if (error) throw error
}

// ---------------------------------------------------------------------------
// Checkout / payments (Edge Functions)
// ---------------------------------------------------------------------------
async function callFunction<T>(name: string, body: object): Promise<T> {
  const { data, error } = await supabase.functions.invoke(name, { body })
  if (error) {
    let message = 'Something went wrong. Please try again.'
    try {
      const parsed = await (
        error as { context: { json(): Promise<{ error?: string }> } }
      ).context.json()
      if (parsed?.error) message = parsed.error
    } catch {
      // keep the default message
    }
    throw new Error(message)
  }
  const result = data as { ok?: boolean; error?: string; data?: T } | null
  if (!result || result.ok === false) throw new Error(result?.error ?? 'Something went wrong.')
  return (result.data ?? null) as T
}

export interface CreateCheckoutIntentInput {
  type: 'product' | 'session'
  id: string
  slotId?: string
  /**
   * The customer's own contribution, in rupees. Only meaningful for
   * `customer_decides` pricing — the server ignores it entirely for a fixed
   * price and re-validates it against the configured minimum.
   */
  amount?: number
  buyerName: string
  buyerEmail: string
  idempotencyKey: string
  /** C11 — optional CAPTCHA token; verified server-side only when configured. */
  captcha_token?: string
}

export async function createCheckoutIntent(
  input: CreateCheckoutIntentInput,
): Promise<CheckoutIntent | null> {
  return callFunction<CheckoutIntent | null>('create-checkout-intent', input)
}

export type CompleteFreePurchaseInput = CreateCheckoutIntentInput

/**
 * Completes a ₹0 order/booking entirely server-side.
 *
 * There is deliberately no client-side "mark as paid" equivalent: this is the
 * only free path, it re-resolves the amount through the shared pricing resolver,
 * and the database rejects any item whose authoritative charge is not ₹0.
 */
export async function completeFreePurchase(
  input: CompleteFreePurchaseInput,
): Promise<CheckoutIntent | null> {
  return callFunction<CheckoutIntent | null>('complete-free-purchase', input)
}

export interface VerifyPaymentInput {
  payment_id: string
  razorpay_order_id?: string
  razorpay_payment_id?: string
  razorpay_signature?: string
}

export async function verifyPayment(input: VerifyPaymentInput): Promise<VerifiedPayment> {
  return callFunction<VerifiedPayment>('verify-payment', input)
}

export async function fetchDelivery(paymentId: string): Promise<DeliveryInfo> {
  return callFunction<DeliveryInfo>('get-delivery', { payment_id: paymentId })
}

export async function fetchOrderDelivery(orderId: string): Promise<DeliveryInfo> {
  return callFunction<DeliveryInfo>('get-delivery', { reference_type: 'order', reference_id: orderId })
}

export async function fetchStorefrontProfileById(
  creatorId: string,
): Promise<StorefrontProfile | null> {
  const { data, error } = await supabase
    .from('profile_storefront')
    .select('*')
    .eq('id', creatorId)
    .maybeSingle()
  if (error) throw error
  return data
}

// ---------------------------------------------------------------------------
// Withdrawals (Edge Function)
// ---------------------------------------------------------------------------

export interface CreateWithdrawalInput {
  amount: number
  idempotencyKey: string
}

export interface CreateWithdrawalResult {
  withdrawal_id: string
  status: string
  amount: number
  already_exists?: boolean
}

export async function createWithdrawal(input: CreateWithdrawalInput): Promise<CreateWithdrawalResult> {
  return callFunction<CreateWithdrawalResult>('create-withdrawal', input)
}

export async function fetchCheckoutItem(
  type: 'product' | 'session',
  id: string,
  slotId?: string | null,
): Promise<CheckoutItemSummary | null> {
  if (type === 'product') {
    const { data: product, error } = await supabase
      .from('products')
      .select(CHECKOUT_PRODUCT_COLUMNS)
      .eq('id', id)
      .maybeSingle()
    if (error) throw error
    if (!product || product.status !== 'published') return null
    const profile = await fetchStorefrontProfileById(product.creator_id)
    return {
      id: product.id,
      title: product.title,
      price: Number(product.price),
      pricing_type: product.pricing_type,
      minimum_price: product.minimum_price === null ? null : Number(product.minimum_price),
      suggested_price: product.suggested_price === null ? null : Number(product.suggested_price),
      thumbnail_url: product.thumbnail_url,
      creator_username: profile?.username ?? null,
      slot: null,
    }
  }

  const { data: session, error } = await supabase
    .from('sessions')
    .select(CHECKOUT_SESSION_COLUMNS)
    .eq('id', id)
    .maybeSingle()
  if (error) throw error
  if (!session || session.status !== 'active' || !slotId) return null

  const { data: slot, error: slotError } = await supabase
    .from('session_slots')
    .select('id, start_time, end_time, status')
    .eq('id', slotId)
    .eq('session_id', session.id)
    .maybeSingle()
  if (slotError) throw slotError
  if (!slot || slot.status !== 'available') return null

  const profile = await fetchStorefrontProfileById(session.creator_id)
  return {
    id: session.id,
    title: session.title,
    price: Number(session.price),
    pricing_type: session.pricing_type,
    minimum_price: session.minimum_price === null ? null : Number(session.minimum_price),
    suggested_price: session.suggested_price === null ? null : Number(session.suggested_price),
    thumbnail_url: null,
    creator_username: profile?.username ?? null,
    slot: { id: slot.id, start_time: slot.start_time, end_time: slot.end_time },
  }
}

// ---------------------------------------------------------------------------
// Page Customizer (per-entity Digital Product / Session page design)
//
// Reads are RLS-scoped to the owner (base table) or go through the published
// public view. The ONLY write path is the save-page-customization edge
// function, which validates the config and verifies entity ownership.
// ---------------------------------------------------------------------------

const PAGE_CUSTOMIZATION_COLUMNS =
  'id, owner_id, entity_type, entity_id, schema_version, draft_config, published_config, draft_version, published_version, status, published_at, created_at, updated_at'

/** One row per customised entity, with just enough detail for the list view. */
export async function fetchPageCustomizations(
  userId: string,
): Promise<PageCustomizationSummary[]> {
  const { data, error } = await supabase
    .from('page_customizations')
    .select('entity_type, entity_id, status, draft_config, updated_at, published_at')
    .eq('owner_id', userId)
  if (error) throw error
  return (data ?? []).map((row) => ({
    entity_type: row.entity_type as PageEntityType,
    entity_id: row.entity_id as string,
    status: row.status as 'draft' | 'published',
    has_draft: row.draft_config !== null,
    updated_at: row.updated_at as string,
    published_at: row.published_at as string | null,
  }))
}

export async function fetchPageCustomization(
  entityType: PageEntityType,
  entityId: string,
  userId: string,
): Promise<PageCustomization | null> {
  const { data, error } = await supabase
    .from('page_customizations')
    .select(PAGE_CUSTOMIZATION_COLUMNS)
    .eq('owner_id', userId)
    .eq('entity_type', entityType)
    .eq('entity_id', entityId)
    .maybeSingle()
  if (error) throw error
  return (data as PageCustomization | null) ?? null
}

/** The published config for a public detail page (null when never published). */
export async function fetchPublishedPageCustomization(
  entityType: PageEntityType,
  entityId: string,
): Promise<PublishedPageCustomization | null> {
  const { data, error } = await supabase
    .from('page_customization_public')
    .select('entity_type, entity_id, published_config, published_version, updated_at')
    .eq('entity_type', entityType)
    .eq('entity_id', entityId)
    .maybeSingle()
  if (error) throw error
  return (data as PublishedPageCustomization | null) ?? null
}

export interface SavePageCustomizationInput {
  action: 'draft' | 'publish' | 'unpublish' | 'reset'
  entityType: PageEntityType
  entityId: string
  config?: PageCustomizationConfig
  expectedVersion?: number
}

export async function savePageCustomization(
  input: SavePageCustomizationInput,
): Promise<PageCustomization | null> {
  return callFunction<PageCustomization | null>('save-page-customization', input)
}

/** Uploads a cropped cover (or other page asset) into the owner's public folder. */
export async function uploadPageAsset(userId: string, file: File): Promise<string> {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? 'jpg'
  const path = `${userId}/${Date.now()}-${Math.random().toString(36).slice(2, 10)}.${ext}`
  const { error } = await supabase.storage
    .from(STORAGE_BUCKETS.pageAssets)
    .upload(path, file, { upsert: false })
  if (error) throw error
  const { data } = supabase.storage.from(STORAGE_BUCKETS.pageAssets).getPublicUrl(path)
  return data.publicUrl
}
export async function fetchSupportCategories(): Promise<SupportCategory[]> {
  const { data, error } = await supabase
    .from('support_categories')
    .select('*')
    .eq('is_active', true)
    .order('display_order')
  if (error) throw error
  return (data ?? []) as SupportCategory[]
}

export async function fetchSupportFaq(published = true): Promise<SupportFaqArticle[]> {
  let query = supabase.from('support_faq_articles').select('*').order('display_order')
  if (published) query = query.eq('is_published', true)
  const { data, error } = await query
  if (error) throw error
  return (data ?? []) as SupportFaqArticle[]
}

export async function fetchSupportSettings(): Promise<SupportSettings | null> {
  const { data, error } = await supabase.from('support_settings').select('*').eq('id', 1).maybeSingle()
  if (error) throw error
  return (data ?? null) as SupportSettings | null
}

export async function fetchSupportSuggestedQuestions(categoryId?: string | null): Promise<SupportSuggestedQuestion[]> {
  let query = supabase
    .from('support_suggested_questions')
    .select('*')
    .eq('is_active', true)
    .order('display_order')
  if (categoryId) query = query.eq('category_id', categoryId)
  const { data, error } = await query
  if (error) throw error
  return (Array.isArray(data) ? data : []) as SupportSuggestedQuestion[]
}

export async function createSupportTicket(input: {
  category_id?: string | null
  subject: string
  description: string
  priority?: string | null
}): Promise<SupportTicket> {
  const userId = (await supabase.auth.getUser()).data.user?.id
  const { data, error } = await supabase
    .from('support_tickets')
    .insert({
      category_id: input.category_id,
      subject: input.subject,
      description: input.description,
      priority: input.priority ?? undefined,
      creator_id: userId,
    })
    .select('*')
    .single()
  if (error) throw error
  const ticket = data as SupportTicket
  // The description doubles as the opening message so a brand-new ticket
  // never shows an empty conversation. The per-ticket client id makes a
  // retried submit converge instead of duplicating the opener.
  const { error: messageError } = await supabase.from('support_messages').insert({
    ticket_id: ticket.id,
    body: input.description,
    client_message_id: `initial-${ticket.id}`,
    sender_id: userId,
    sender_role: 'creator',
    message_type: 'public',
  })
  if (messageError && messageError.code !== '23505' && import.meta.env.DEV) {
    console.warn('[support] createSupportTicket opener failed', messageError.code, messageError.message)
  }
  return ticket
}

export async function fetchMySupportTickets(): Promise<SupportTicket[]> {
  const { data, error } = await supabase
    .from('support_tickets')
    .select('*, support_categories(name, icon)')
    .is('deleted_at', null)
    .order('last_message_at', { ascending: false, nullsFirst: false })
    .order('created_at', { ascending: false })
  if (error) throw error
  return (data ?? []) as SupportTicket[]
}

export async function fetchMySupportReadStates(): Promise<SupportTicketReadState[]> {
  const { data, error } = await supabase.from('support_ticket_read_states').select('*')
  if (error) throw error
  return (data ?? []) as SupportTicketReadState[]
}

export async function fetchLatestTicketMessage(ticketId: string): Promise<SupportMessage | null> {
  const { data, error } = await supabase
    .from('support_messages')
    .select('*, sender:sender_id(id, name, username, avatar_url)')
    .eq('ticket_id', ticketId)
    .is('deleted_at', null)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (error) throw error
  return (data ?? null) as SupportMessage | null
}

export async function fetchSupportTicket(id: string): Promise<SupportTicket> {
  const { data, error } = await supabase
    .from('support_tickets')
    .select('*, support_categories(*)')
    .eq('id', id)
    .single()
  if (error) throw error
  return data as SupportTicket
}

export async function fetchSupportMessages(ticketId: string): Promise<SupportMessage[]> {
  const { data, error } = await supabase
    .from('support_messages')
    .select('*, sender:sender_id(id, name, username, avatar_url)')
    .eq('ticket_id', ticketId)
    .is('deleted_at', null)
    .order('created_at', { ascending: true })
  if (error) throw error
  return (data ?? []) as SupportMessage[]
}

export async function sendSupportMessage(input: {
  ticket_id: string
  body: string
  client_message_id?: string | null
}): Promise<SupportMessage> {
  const user = (await supabase.auth.getUser()).data.user
  const clientId = input.client_message_id ?? (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`)
  const { data, error } = await supabase
    .from('support_messages')
    .insert({
      ticket_id: input.ticket_id,
      body: input.body,
      client_message_id: clientId,
      sender_id: user?.id,
      sender_role: 'creator',
      message_type: 'public',
    })
    .select('*')
    .single()
  // Idempotent retry: the hardening migration uniques
  // (ticket_id, client_message_id), so a retried send converges on the
  // original row instead of duplicating the message.
  if (error && error.code === '23505') {
    const { data: existing, error: fetchError } = await supabase
      .from('support_messages')
      .select('*')
      .eq('ticket_id', input.ticket_id)
      .eq('client_message_id', clientId)
      .maybeSingle()
    if (fetchError) throw fetchError
    if (existing) return existing as SupportMessage
  }
  if (error) throw error
  return data as SupportMessage
}

export async function fetchSupportAttachments(ticketId: string): Promise<SupportAttachment[]> {
  const { data, error } = await supabase
    .from('support_attachments')
    .select('*')
    .eq('ticket_id', ticketId)
    .is('deleted_at', null)
    .order('created_at', { ascending: true })
  if (error) throw error
  return (Array.isArray(data) ? data : []) as SupportAttachment[]
}

export async function supportAttachmentSignedUrl(storagePath: string): Promise<string> {
  const { data, error } = await supabase.storage
    .from(STORAGE_BUCKETS.supportAttachments)
    .createSignedUrl(storagePath, SUPPORT_LIMITS.attachmentUrlSeconds)
  if (error) throw error
  return data.signedUrl
}

function sanitizeSupportFilename(name: string): string {
  const base = name.split('/').pop()?.split('\\').pop() ?? 'file'
  return base.replace(/[^a-zA-Z0-9._-]+/g, '-').slice(0, 120) || 'file'
}

/** Uploads one file into the private support bucket and links it to the ticket. */
export async function uploadSupportAttachment(input: {
  file: File
  ticket_id: string
  message_id?: string | null
}): Promise<SupportAttachment> {
  const user = (await supabase.auth.getUser()).data.user
  if (!user) throw new Error('Not signed in')
  let maxBytes = SUPPORT_LIMITS.attachmentFallbackMaxBytes
  let allowed: string[] = [...SUPPORT_LIMITS.attachmentFallbackTypes]
  try {
    const settings = await fetchSupportSettings()
    if (settings) {
      maxBytes = settings.attachment_max_size_mb * 1024 * 1024
      if (settings.attachment_allowed_types.length > 0) allowed = settings.attachment_allowed_types
    }
  } catch {
    // Offline or RLS failure: fall back to the client mirror rather than
    // blocking the upload UI with a settings error.
  }
  if (input.file.size > maxBytes) {
    throw new Error(`File is too large (max ${(maxBytes / 1024 / 1024).toFixed(0)} MB)`)
  }
  if (!allowed.includes(input.file.type)) {
    throw new Error('This file type is not allowed')
  }
  const safe = sanitizeSupportFilename(input.file.name)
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
    // Never leave an orphaned object behind a rejected metadata row.
    await supabase.storage.from(STORAGE_BUCKETS.supportAttachments).remove([path]).catch(() => {})
    throw error
  }
  return data as SupportAttachment
}

export async function markSupportTicketRead(ticketId: string) {
  const user = (await supabase.auth.getUser()).data.user
  if (!user) return
  // onConflict targets the (ticket_id, user_id) unique pair so reopening a
  // conversation updates the existing read state instead of stacking rows.
  const { error } = await supabase
    .from('support_ticket_read_states')
    .upsert(
      {
        ticket_id: ticketId,
        user_id: user.id,
        last_read_at: new Date().toISOString(),
      },
      { onConflict: 'ticket_id,user_id' },
    )
  if (error && import.meta.env.DEV) {
    console.warn('[support] markSupportTicketRead failed', error.code, error.message)
  }
}

