import { MutationCache, QueryClient, QueryCache } from '@tanstack/react-query'
import { captureError } from './observability'

/**
 * Every query/mutation that exhausts its retries is captured as a redacted,
 * correlated observability event. React Query errors are swallowed by design
 * (the UI renders an ErrorState), so without this hook they would be invisible
 * in production. De-duplication and redaction happen inside `captureError`.
 *
 * Expected control-flow outcomes are filtered out so the channel stays
 * actionable: "no rows" (PGRST116), 401/403/404 (not signed in / not allowed /
 * not there) and aborted requests are routine, not incidents.
 */
const isExpectedFailure = (error: unknown): boolean => {
  const e = error as { code?: string; status?: number; message?: string } | null
  if (e?.code === 'PGRST116') return true
  if (e?.status === 401 || e?.status === 403 || e?.status === 404) return true
  const message = e?.message ?? ''
  return message.includes('aborted') || message.includes('CancelledError')
}

const captureQueryFailure = (error: unknown, queryKey?: readonly unknown[]): void => {
  if (isExpectedFailure(error)) return
  const root = Array.isArray(queryKey) ? String(queryKey[0] ?? '') : ''
  captureError(error, { source: 'query', op: root || undefined })
}

/**
 * The review queue's filter set (Phase 5).
 *
 * Declared here because the query key is built from it and queryClient.ts is
 * below the features, so importing the type from the admin feature would be a
 * cycle. Every field is part of the cache identity: two different filter sets
 * are two different queues, and a queue must never show another filter's rows.
 *
 * `campaignId` scopes the queue to one campaign; `claimed` is the reviewer's own
 * view ('me' = held by me, 'claimed' = held by anyone, 'unclaimed' = free).
 */
export interface AdminClipQueueFilters {
  campaignId: string | null
  status: string
  platform: string
  checklistOutcome: string
  claimed: string
  search: string
  page: number
}

export const queryClient = new QueryClient({
  queryCache: new QueryCache({
    onError: (error, query) => captureQueryFailure(error, query.queryKey),
  }),
  mutationCache: new MutationCache({
    onError: (error, _vars, _ctx, mutation) =>
      captureQueryFailure(error, mutation.options.mutationKey),
  }),
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      gcTime: 5 * 60_000,
      refetchOnWindowFocus: false,
      retry: (failureCount, error) => {
        const status = (error as { status?: number; code?: string } | null)?.status
        const code = (error as { code?: string } | null)?.code
        if (status === 401 || status === 403 || status === 404) return false
        if (code === 'PGRST116') return false
        return failureCount < 2
      },
    },
    mutations: {
      retry: 0,
    },
  },
})

export const queryKeys = {
  profile: (userId: string | null) => ['profile', userId] as const,
  settings: ['settings'] as const,
  overview: (userId: string | null) => ['overview', userId] as const,
  products: (userId: string | null) => ['products', userId] as const,
  product: (id: string, userId: string | null) => ['product', id, userId] as const,
  sessions: (userId: string | null) => ['sessions', userId] as const,
  session: (id: string, userId: string | null) => ['session', id, userId] as const,
  slots: (sessionId: string | null) => ['slots', sessionId] as const,
  orders: (userId: string | null, role: string = 'seller', status: string = 'all', page = 0) =>
    ['orders', userId, role, status, page] as const,
  bookings: (
    userId: string | null,
    role: string = 'seller',
    scope: string = 'all',
    status: string = 'all',
    page = 0,
  ) => ['bookings', userId, role, scope, status, page] as const,
  balance: (userId: string | null) => ['balance', userId] as const,
  transactions: (userId: string | null) => ['transactions', userId] as const,
  withdrawals: (userId: string | null) => ['withdrawals', userId] as const,
  adminWithdrawals: (search: string, status: string, from: string | null, to: string | null, page: number) =>
    ['admin-withdrawals', search, status, from ?? '', to ?? '', page] as const,
  adminWithdrawal: (id: string) => ['admin-withdrawal', id] as const,
  adminWithdrawalStats: ['admin-withdrawal-stats'] as const,
  adminOverview: (from: string, to: string) => ['admin-overview', from, to] as const,
  adminPinStatus: ['admin-pin-status'] as const,
  adminCreators: (search: string, status: string, role: string, page: number) =>
    ['admin-creators', search, status, role ?? 'any', page] as const,
  adminCreator: (id: string) => ['admin-creator', id] as const,
  adminCreatorAudit: (userId: string, page: number) => ['admin-creator-audit', userId, page] as const,
  /** The creator's clipping money (Phase 10), read via creator_clipped_summary. */
  adminCreatorClips: (id: string) => ['admin-creator-clips', id] as const,
  adminProducts: (
    search: string,
    status: string,
    priceMin: number | null,
    priceMax: number | null,
    page: number,
  ) => ['admin-products', search, status, priceMin ?? '', priceMax ?? '', page] as const,
  adminProduct: (id: string) => ['admin-product', id] as const,
  adminSessions: (search: string, status: string, page: number) =>
    ['admin-sessions', search, status, page] as const,
  adminSession: (id: string) => ['admin-session', id] as const,
  adminThemes: (search: string, status: string, page: number) =>
    ['admin-themes', search, status, page] as const,
  adminTheme: (id: string) => ['admin-theme', id] as const,
  adminOrders: (
    search: string,
    status: string,
    paymentStatus: string | null,
    from: string | null,
    to: string | null,
    creator: string | null,
    page: number,
  ) =>
    [
      'admin-orders',
      search,
      status,
      paymentStatus ?? 'any',
      from ?? '',
      to ?? '',
      creator ?? '',
      page,
    ] as const,
  adminOrder: (id: string) => ['admin-order', id] as const,
  adminOrderCohorts: (search: string, from: string | null, to: string | null, creator: string | null) =>
    ['admin-order-cohorts', search, from ?? '', to ?? '', creator ?? ''] as const,
  adminBookings: (
    search: string,
    status: string,
    scope: string,
    from: string | null,
    to: string | null,
    creator: string | null,
    slotFlag: string,
    page: number,
  ) =>
    [
      'admin-bookings',
      search,
      status,
      scope,
      from ?? '',
      to ?? '',
      creator ?? '',
      slotFlag,
      page,
    ] as const,
  adminBooking: (id: string) => ['admin-booking', id] as const,
  adminPayments: (
    search: string,
    status: string,
    type: string,
    from: string | null,
    to: string | null,
    page: number,
  ) =>
    [
      'admin-payments',
      search,
      status,
      type,
      from ?? '',
      to ?? '',
      page,
    ] as const,
  adminPayment: (id: string) => ['admin-payment', id] as const,
  adminTransactions: (
    type: string,
    from: string | null,
    to: string | null,
    search: string,
    page: number,
  ) => ['admin-transactions', type, from ?? '', to ?? '', search, page] as const,
  adminTransactionsTotals: (type: string, from: string | null, to: string | null, search: string) =>
    ['admin-transactions-totals', type, from ?? '', to ?? '', search] as const,
  adminBalances: (sort: string, search: string, page: number) =>
    ['admin-balances', sort, search, page] as const,
  adminBalancesTotals: ['admin-balances-totals'] as const,
  adminReconciliationFindings: (status: string, kind: string, page: number) =>
    ['admin-reconciliation-findings', status, kind, page] as const,
  adminRevenueSummary: (
    from: string,
    to: string,
    bucket: string,
    creator: string | null,
    product: string | null,
    session: string | null,
  ) =>
    [
      'admin-revenue-summary',
      from,
      to,
      bucket,
      creator ?? '',
      product ?? '',
      session ?? '',
    ] as const,
  adminProfit: (from: string, to: string, bucket: string) =>
    ['admin-profit', from, to, bucket] as const,
  adminAudit: (
    search: string,
    action: string,
    actor: string,
    entityType: string,
    from: string | null,
    to: string | null,
    page: number,
  ) =>
    [
      'admin-audit',
      search,
      action,
      actor,
      entityType,
      from ?? '',
      to ?? '',
      page,
    ] as const,
  autodmAccess: (userId: string | null) => ['autodm-access', userId] as const,
  autodmHistory: (userId: string | null) => ['autodm-history', userId] as const,
  adminAutoDMRequests: (search: string, status: string, from: string | null, to: string | null, page: number) =>
    ['admin-autodm-requests', search, status, from ?? '', to ?? '', page] as const,
  adminAutoDMStats: ['admin-autodm-stats'] as const,
  adminAutoDMRequestAudit: (id: string) => ['admin-autodm-request-audit', id] as const,
adminClipCampaigns: (
    search: string,
    status: string,
    page: number,
    sortKey: string = 'title',
    sortDir: string = 'asc',
  ) => ['admin-clip-campaigns', { search, status, page, sortKey, sortDir }] as const,
  adminClipCampaign: (id: string) => ['admin-clip-campaign', id] as const,
  /** One-request campaign financial report (Phase 10). */
  adminClipReport: (id: string) => ['admin-clip-report', id] as const,
  /**
   * Phase 5 review queue. The filter object is carried whole in the key so a
   * change to any filter is a different cache entry, rather than one entry that
   * has to be compared field by field on every read.
   */
  adminClipQueue: (filters: AdminClipQueueFilters) => ['admin-clip-queue', filters] as const,
  /** One clip plus its append-only trail. */
  adminClip: (id: string) => ['admin-clip', id] as const,
  clipCampaignsBrowse: ['clip-campaigns-browse'] as const,
  clipCampaignsMine: (userId: string | null) => ['clip-campaigns-mine', userId] as const,
  /** Keyed by userId like clipCampaignsMine, so a sign-out cannot leak clips. */
  clipsMine: (userId: string | null) => ['clips-mine', userId] as const,
  /** Phase 8 earnings payload (creator_clipped_summary), keyed by userId so a
   *  sign-out or account switch can never show another creator's totals. */
  clipsSummary: (userId: string | null) => ['clips-summary', userId] as const,
  clipHistory: (clipId: string | null) => ['clip-history', clipId] as const,
  publishedThemes: ['published-themes'] as const,
  storefront: (username: string) => ['storefront', username] as const,
  storefrontHeader: (username: string) => ['storefront-header', username] as const,
  myStorefront: (userId: string | null) => ['my-storefront', userId] as const,
  testimonials: (creatorId: string | null) => ['testimonials', creatorId] as const,
  faq: (creatorId: string | null) => ['faq', creatorId] as const,
  publicFaq: (username: string) => ['public-faq', username] as const,
  storefrontStats: (creatorId: string) => ['storefront-stats', creatorId] as const,
  publicProduct: (id: string) => ['public-product', id] as const,
  publicSession: (id: string) => ['public-session', id] as const,
  payment: (id: string) => ['payment', id] as const,
  delivery: (paymentId: string) => ['delivery', paymentId] as const,
  checkoutItem: (type: string, id: string, slotId: string | null) =>
    ['checkout-item', type, id, slotId ?? 'none'] as const,
  /** Page customizer (per-entity product/session page design). */
  pageCustomizationList: (userId: string | null) => ['page-customizations', userId] as const,
  pageCustomization: (entityType: string, entityId: string, userId: string | null) =>
    ['page-customization', entityType, entityId, userId] as const,
  publicPageCustomization: (entityType: string, entityId: string) =>
    ['public-page-customization', entityType, entityId] as const,
}


// Support query keys. Creator caches are always scoped by user id so one
// creator's tickets can never leak into another creator's view.
export const supportKeys = {
  all: ['support'] as const,
  categories: () => [...supportKeys.all, 'categories'] as const,
  faq: (published?: boolean) => [...supportKeys.all, 'faq', published ? 'published' : 'all'] as const,
  tickets: (filters?: Record<string, unknown>) => [...supportKeys.all, 'tickets', filters ?? {}] as const,
  ticketsMine: (userId: string | null) => [...supportKeys.all, 'tickets', 'mine', userId ?? 'signed-out'] as const,
  ticket: (id: string, userId: string | null) => [...supportKeys.all, 'ticket', id, userId ?? 'signed-out'] as const,
  messages: (ticketId: string) => [...supportKeys.all, 'messages', ticketId] as const,
  readStates: (userId: string | null) => [...supportKeys.all, 'read-states', userId ?? 'signed-out'] as const,
  unreadCount: () => [...supportKeys.all, 'unread-count'] as const,
  macros: () => [...supportKeys.all, 'macros'] as const,
  settings: () => [...supportKeys.all, 'settings'] as const,
}

