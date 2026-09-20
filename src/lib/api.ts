import { supabase } from './supabase'
import type {
  AdminWithdrawal,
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
  Paged,
  Payment,
  PlatformSettings,
  Product,
  Profile,
  PublicStorefront,
  Session,
  SessionSlot,
  StorefrontConfig,
  StorefrontFaqItem,
  StorefrontProduct,
  StorefrontProfile,
  StorefrontSession,
  StorefrontStats,
  StorefrontTestimonial,
  Testimonial,
  TransactionRow,
  VerifiedPayment,
  Withdrawal,
} from './types'

// ---------------------------------------------------------------------------
// Profiles
// ---------------------------------------------------------------------------
export async function fetchProfile(userId: string): Promise<Profile> {
  const { data, error } = await supabase.from('profiles').select('*').eq('id', userId).single()
  if (error) throw error
  return data
}

export async function updateProfile(userId: string, patch: Partial<Profile>): Promise<Profile> {
  const { data, error } = await supabase.from('profiles').update(patch).eq('id', userId).select('*').single()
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
    .select('id, creator_id, title, description, price, thumbnail_url, status, is_featured, is_bestseller, created_at')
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
    .select('id, creator_id, title, description, duration_minutes, price, status, is_featured, is_bestseller, created_at')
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
    .select('id, creator_id, title, description, price, thumbnail_url, status, is_featured, is_bestseller, created_at')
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
    .select('id, creator_id, title, description, duration_minutes, price, status, is_featured, is_bestseller, created_at')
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
// Orders / Bookings (seller or buyer)
// ---------------------------------------------------------------------------
export async function fetchOrdersForUser(userId: string, role: 'seller' | 'buyer') {
  const query = supabase.from('orders').select('*').order('created_at', { ascending: false })
  if (role === 'seller') query.eq('seller_creator_id', userId)
  else query.eq('buyer_creator_id', userId)
  const { data, error } = await query
  if (error) throw error
  return data ?? []
}

export async function fetchOrder(id: string) {
  const { data, error } = await supabase.from('orders').select('*').eq('id', id).maybeSingle()
  if (error) throw error
  return data
}

export async function fetchBookingsForUser(userId: string, role: 'seller' | 'buyer') {
  const query = supabase.from('bookings').select('*').order('created_at', { ascending: false })
  if (role === 'seller') query.eq('seller_creator_id', userId)
  else query.eq('buyer_creator_id', userId)
  const { data, error } = await query
  if (error) throw error
  return data ?? []
}

export async function fetchBooking(id: string) {
  const { data, error } = await supabase.from('bookings').select('*').eq('id', id).maybeSingle()
  if (error) throw error
  return data
}

// ---------------------------------------------------------------------------
// Ledger / payments (owner)
// ---------------------------------------------------------------------------
export async function fetchLedger(userId: string): Promise<LedgerEntry[]> {
  const { data, error } = await supabase
    .from('ledger_entries')
    .select('*')
    .eq('creator_id', userId)
    .order('created_at', { ascending: false })
  if (error) throw error
  return data ?? []
}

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

export async function fetchMyPayments(userId: string): Promise<Payment[]> {
  const { data, error } = await supabase
    .from('payments')
    .select('*')
    .eq('seller_creator_id', userId)
    .order('created_at', { ascending: false })
  if (error) throw error
  return data ?? []
}

// ---------------------------------------------------------------------------
// Platform settings
// ---------------------------------------------------------------------------
export async function fetchPlatformSettings(): Promise<PlatformSettings> {
  const { data, error } = await supabase.from('platform_settings').select('*').eq('id', 1).single()
  if (error) throw error
  return data
}

export async function updatePlatformSettings(patch: Pick<PlatformSettings, 'commission_rate' | 'transaction_fee_rate'>): Promise<PlatformSettings> {
  const { data, error } = await supabase.from('platform_settings').update(patch).eq('id', 1).select('*').single()
  if (error) throw error
  return data
}

// ---------------------------------------------------------------------------
// Storage
// ---------------------------------------------------------------------------
export async function uploadPublicFile(
  bucket: 'avatars' | 'product-thumbnails' | 'storefront-images',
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

export async function removePublicObject(bucket: string, path: string): Promise<void> {
  if (!path) return
  await supabase.storage.from(bucket).remove([path])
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
// Admin
// ---------------------------------------------------------------------------
export async function fetchAllCreators(search?: string) {
  let query = supabase.from('profiles').select('*').order('created_at', { ascending: false })
  if (search?.trim()) {
    query = query.or(`name.ilike.%${search.trim()}%,username.ilike.%${search.trim()}%,email.ilike.%${search.trim()}%`)
  }
  const { data, error } = await query
  if (error) throw error
  return data ?? []
}

export async function fetchCreatorAdmin(id: string): Promise<Profile | null> {
  const { data, error } = await supabase.from('profiles').select('*').eq('id', id).maybeSingle()
  if (error) throw error
  return data
}

export async function fetchAllProducts(search?: string) {
  let query = supabase.from('products').select('*').order('created_at', { ascending: false })
  if (search?.trim()) query = query.or(`title.ilike.%${search.trim()}%`)
  const { data, error } = await query
  if (error) throw error
  return data ?? []
}

export async function fetchAllSessions(search?: string) {
  let query = supabase.from('sessions').select('*').order('created_at', { ascending: false })
  if (search?.trim()) query = query.or(`title.ilike.%${search.trim()}%`)
  const { data, error } = await query
  if (error) throw error
  return data ?? []
}

export async function fetchAllOrders(search?: string) {
  let query = supabase.from('orders').select('*').order('created_at', { ascending: false })
  if (search?.trim()) {
    query = query.or(`buyer_email.ilike.%${search.trim()}%,buyer_name.ilike.%${search.trim()}%`)
  }
  const { data, error } = await query
  if (error) throw error
  return data ?? []
}

export async function fetchAllBookings() {
  const { data, error } = await supabase.from('bookings').select('*').order('created_at', { ascending: false })
  if (error) throw error
  return data ?? []
}

export async function fetchAllPayments() {
  const { data, error } = await supabase.from('payments').select('*').order('created_at', { ascending: false })
  if (error) throw error
  return data ?? []
}

export async function fetchAllWithdrawals() {
  const { data, error } = await supabase.from('withdrawals').select('*').order('created_at', { ascending: false })
  if (error) throw error
  return data ?? []
}

export type CreatorFinancials = {
  orders: Order[]
  bookings: Booking[]
  ledger: LedgerEntry[]
  withdrawals: Withdrawal[]
}

export async function fetchCreatorFinancials(creatorId: string): Promise<CreatorFinancials> {
  const [orders, bookings, ledger, withdrawals] = await Promise.all([
    supabase.from('orders').select('*').or(`seller_creator_id.eq.${creatorId},buyer_creator_id.eq.${creatorId}`),
    supabase.from('bookings').select('*').or(`seller_creator_id.eq.${creatorId},buyer_creator_id.eq.${creatorId}`),
    supabase.from('ledger_entries').select('*').eq('creator_id', creatorId),
    supabase.from('withdrawals').select('*').eq('creator_id', creatorId),
  ])
  const first = (r: { data: unknown[] | null; error: { message: string } | null }) => {
    if (r.error) throw r.error
    return (r.data ?? []) as never[]
  }
  return { orders: first(orders), bookings: first(bookings), ledger: first(ledger), withdrawals: first(withdrawals) }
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
  buyerName: string
  buyerEmail: string
  idempotencyKey: string
}

export async function createCheckoutIntent(
  input: CreateCheckoutIntentInput,
): Promise<CheckoutIntent | null> {
  return callFunction<CheckoutIntent | null>('create-checkout-intent', input)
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

export async function fetchBookingDelivery(bookingId: string): Promise<DeliveryInfo> {
  return callFunction<DeliveryInfo>('get-delivery', {
    reference_type: 'booking',
    reference_id: bookingId,
  })
}

export async function fetchPayment(id: string): Promise<Payment | null> {
  const { data, error } = await supabase.from('payments').select('*').eq('id', id).maybeSingle()
  if (error) throw error
  return data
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

// ---------------------------------------------------------------------------
// Admin Withdrawal Management (direct RPC — server-side, admin-gated in SQL)
// ---------------------------------------------------------------------------

export type ReviewWithdrawalAction = 'approve' | 'reject'

export interface ReviewWithdrawalResult {
  ok: boolean
  status?: string
  unchanged?: boolean
  reversed?: boolean
  withdrawal_id?: string
  error?: string
}

function friendlyWithdrawalError(code: string | undefined): Error {
  switch (code) {
    case 'withdrawal_not_found':
      return new Error('That withdrawal no longer exists.')
    case 'invalid_action':
      return new Error('Invalid review action.')
    case 'invalid_state':
      return new Error('Only pending withdrawals can be reviewed.')
    case 'reason_required':
      return new Error('Please enter a reason for rejection.')
    case 'invalid_reference':
      return new Error('Enter a valid transaction / UTR reference (4–64 characters).')
    case 'reference_mismatch':
      return new Error('This withdrawal was already completed with a different reference.')
    case 'not_authorized':
      return new Error('You don’t have access to this information.')
    default:
      return new Error('We couldn’t update this withdrawal. Please try again.')
  }
}

function throwWithdrawalResult(result: ReviewWithdrawalResult): ReviewWithdrawalResult {
  if (!result?.ok) throw friendlyWithdrawalError(result?.error)
  return result
}

export async function reviewWithdrawal(input: {
  withdrawal_id: string
  action: ReviewWithdrawalAction
  reason?: string
}): Promise<ReviewWithdrawalResult> {
  const { data, error } = await supabase.rpc('review_withdrawal', {
    p_withdrawal_id: input.withdrawal_id,
    p_action: input.action,
    p_reason: input.reason ?? null,
  })
  if (error) throw friendlyWithdrawalError(error.message)
  return throwWithdrawalResult(data as ReviewWithdrawalResult)
}

export async function completeWithdrawal(input: {
  withdrawal_id: string
  reference_id: string
}): Promise<ReviewWithdrawalResult> {
  const { data, error } = await supabase.rpc('complete_withdrawal', {
    p_withdrawal_id: input.withdrawal_id,
    p_reference_id: input.reference_id,
  })
  if (error) throw friendlyWithdrawalError(error.message)
  return throwWithdrawalResult(data as ReviewWithdrawalResult)
}

export async function fetchAdminWithdrawals(
  status: string | null = null,
  page = 0,
  pageSize = PAGE_SIZE,
): Promise<Paged<AdminWithdrawal>> {
  const { data, error } = await supabase.rpc('admin_withdrawals', {
    p_status: status,
    p_limit: pageSize,
    p_offset: page * pageSize,
  })
  if (error) throw friendlyWithdrawalError(error.message)
  const rows = (data ?? []) as AdminWithdrawal[]
  return { rows, total: Number(rows[0]?.total_count ?? 0) }
}

export async function fetchCheckoutItem(
  type: 'product' | 'session',
  id: string,
  slotId?: string | null,
): Promise<CheckoutItemSummary | null> {
  if (type === 'product') {
    const { data: product, error } = await supabase
      .from('products')
      .select('id, creator_id, title, price, thumbnail_url, status')
      .eq('id', id)
      .maybeSingle()
    if (error) throw error
    if (!product || product.status !== 'published') return null
    const profile = await fetchStorefrontProfileById(product.creator_id)
    return {
      id: product.id,
      title: product.title,
      price: Number(product.price),
      thumbnail_url: product.thumbnail_url,
      creator_username: profile?.username ?? null,
      slot: null,
    }
  }

  const { data: session, error } = await supabase
    .from('sessions')
    .select('id, creator_id, title, price, status')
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
    thumbnail_url: null,
    creator_username: profile?.username ?? null,
    slot: { id: slot.id, start_time: slot.start_time, end_time: slot.end_time },
  }
}