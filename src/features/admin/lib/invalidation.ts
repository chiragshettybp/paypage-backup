import type { QueryClient } from '@tanstack/react-query'
import { queryKeys, type AdminClipQueueFilters } from '../../../lib/queryClient'

export const adminQueryKeys = {
  withdrawals: (search: string, status: string, from: string | null, to: string | null, page: number) =>
    queryKeys.adminWithdrawals(search, status, from, to, page),
  withdrawal: (id: string) => queryKeys.adminWithdrawal(id),
  withdrawalStats: queryKeys.adminWithdrawalStats,
  overview: (from: string, to: string) => queryKeys.adminOverview(from, to),
  creators: (search: string, status: string, role: string, page: number) =>
    queryKeys.adminCreators(search, status, role, page),
  creator: (id: string) => queryKeys.adminCreator(id),
  creatorAudit: (userId: string, page: number) => queryKeys.adminCreatorAudit(userId, page),
  creatorClips: (id: string) => queryKeys.adminCreatorClips(id),
  products: (
    search: string,
    status: string,
    priceMin: number | null,
    priceMax: number | null,
    page: number,
  ) => queryKeys.adminProducts(search, status, priceMin, priceMax, page),
  product: (id: string) => queryKeys.adminProduct(id),
  sessions: (search: string, status: string, page: number) => queryKeys.adminSessions(search, status, page),
  session: (id: string) => queryKeys.adminSession(id),
  themes: (search: string, status: string, page: number) => queryKeys.adminThemes(search, status, page),
  theme: (id: string) => queryKeys.adminTheme(id),
  orders: (
    search: string,
    status: string,
    paymentStatus: string | null,
    from: string | null,
    to: string | null,
    creator: string | null,
    page: number,
  ) => queryKeys.adminOrders(search, status, paymentStatus, from, to, creator, page),
  order: (id: string) => queryKeys.adminOrder(id),
  orderCohorts: (search: string, from: string | null, to: string | null, creator: string | null) =>
    queryKeys.adminOrderCohorts(search, from, to, creator),
  bookings: (
    search: string,
    status: string,
    scope: string,
    from: string | null,
    to: string | null,
    creator: string | null,
    slotFlag: string,
    page: number,
  ) => queryKeys.adminBookings(search, status, scope, from, to, creator, slotFlag, page),
  booking: (id: string) => queryKeys.adminBooking(id),
  payments: (
    search: string,
    status: string,
    type: string,
    from: string | null,
    to: string | null,
    page: number,
  ) => queryKeys.adminPayments(search, status, type, from, to, page),
  payment: (id: string) => queryKeys.adminPayment(id),
  transactions: (type: string, from: string | null, to: string | null, search: string, page: number) =>
    queryKeys.adminTransactions(type, from, to, search, page),
  transactionsTotals: (type: string, from: string | null, to: string | null, search: string) =>
    queryKeys.adminTransactionsTotals(type, from, to, search),
  balances: (sort: string, search: string, page: number) => queryKeys.adminBalances(sort, search, page),
  balancesTotals: queryKeys.adminBalancesTotals,
  reconciliationFindings: (status: string, kind: string, page: number) =>
    queryKeys.adminReconciliationFindings(status, kind, page),
  revenueSummary: (
    from: string,
    to: string,
    bucket: string,
    creator: string | null,
    product: string | null,
    session: string | null,
  ) => queryKeys.adminRevenueSummary(from, to, bucket, creator, product, session),
  profit: (from: string, to: string, bucket: string) => queryKeys.adminProfit(from, to, bucket),
  audit: (
    search: string,
    action: string,
    actor: string,
    entityType: string,
    from: string | null,
    to: string | null,
    page: number,
  ) => queryKeys.adminAudit(search, action, actor, entityType, from, to, page),
  autoDMRequests: (search: string, status: string, from: string | null, to: string | null, page: number) =>
    queryKeys.adminAutoDMRequests(search, status, from, to, page),
  autoDMStats: queryKeys.adminAutoDMStats,
  autoDMRequest: (id: string) => ['admin-autodm-request', id] as const,
  autoDMRequestAudit: (id: string) => queryKeys.adminAutoDMRequestAudit(id),
  clipCampaigns: (search: string, status: string, page: number, sortKey = 'title', sortDir = 'asc') =>
    queryKeys.adminClipCampaigns(search, status, page, sortKey, sortDir),
  clipCampaign: (id: string) => queryKeys.adminClipCampaign(id),
  clipReport: (id: string) => queryKeys.adminClipReport(id),
  clipQueue: (filters: AdminClipQueueFilters) => queryKeys.adminClipQueue(filters),
  clip: (id: string) => queryKeys.adminClip(id),
} as const

const invalidationExact: readonly (readonly string[])[] = [
  queryKeys.adminWithdrawalStats,
  queryKeys.adminBalancesTotals,
  queryKeys.adminAutoDMStats,
  queryKeys.publishedThemes,
]

const invalidationPrefixes: readonly (readonly string[])[] = [
  ['admin-withdrawals'],
  ['admin-withdrawal'],
  ['admin-overview'],
  ['admin-creators'],
  ['admin-creator-clips'],
  ['admin-products'],
  ['admin-sessions'],
  ['admin-themes'],
  ['admin-orders'],
  ['admin-bookings'],
  ['admin-payments'],
  ['admin-transactions'],
  ['admin-transactions-totals'],
  ['admin-balances'],
  ['admin-reconciliation-findings'],
  ['admin-revenue-summary'],
  ['admin-profit'],
  ['admin-audit'],
  ['admin-autodm-requests'],
  ['admin-autodm-request'],
  ['admin-autodm-request-audit'],
  ['admin-clip-campaigns'],
  ['admin-clip-campaign'],
  ['admin-clip-report'],
  ['admin-clip-queue'],
  ['admin-clip'],
]

export function invalidateAdmin(client: QueryClient): void {
  for (const key of invalidationExact) client.invalidateQueries({ queryKey: key })
  for (const prefix of invalidationPrefixes) client.invalidateQueries({ queryKey: prefix })
}

export function invalidateCreator(client: QueryClient, creatorId: string): void {
  client.invalidateQueries({ queryKey: ['admin-creators'] })
  client.invalidateQueries({ queryKey: ['admin-creator', creatorId] })
  client.invalidateQueries({ queryKey: ['admin-creator-audit', creatorId] })
  client.invalidateQueries({ queryKey: ['admin-creator-clips', creatorId] })
  client.invalidateQueries({ queryKey: ['admin-overview'] })
}

export function invalidateCatalogue(client: QueryClient, entityId: string): void {
  client.invalidateQueries({ queryKey: ['admin-products'] })
  client.invalidateQueries({ queryKey: ['admin-sessions'] })
  client.invalidateQueries({ queryKey: ['admin-product', entityId] })
  client.invalidateQueries({ queryKey: ['admin-session', entityId] })
  client.invalidateQueries({ queryKey: ['admin-overview'] })
  client.invalidateQueries({ queryKey: ['products'] })
  client.invalidateQueries({ queryKey: ['sessions'] })
  client.invalidateQueries({ queryKey: ['storefront'] })
}

export function invalidateThemes(client: QueryClient): void {
  client.invalidateQueries({ queryKey: ['admin-themes'] })
}

/** After a booking lifecycle write: refresh admin commerce lists/details plus
 *  the creator-side orders/bookings feeds and the overview stats (the cohorts
 *  and dashboard counts derive from the same tables). */
export function invalidateCommerce(client: QueryClient, bookingId?: string): void {
  client.invalidateQueries({ queryKey: ['admin-orders'] })
  client.invalidateQueries({ queryKey: ['admin-order-cohorts'] })
  client.invalidateQueries({ queryKey: ['admin-bookings'] })
  if (bookingId) client.invalidateQueries({ queryKey: ['admin-booking', bookingId] })
  client.invalidateQueries({ queryKey: ['admin-overview'] })
  client.invalidateQueries({ queryKey: ['orders'] })
  client.invalidateQueries({ queryKey: ['bookings'] })
}

/** After a payment capture/fail/refund write: refresh the payments surfaces,
 *  the linked order/booking detail and lists, the creator-side feeds and the
 *  overview stats (balances/earnings re-derive from the immutable ledger). */
export function invalidatePayments(
  client: QueryClient,
  paymentId?: string,
  reference?: { type: 'order' | 'booking'; id: string },
): void {
  client.invalidateQueries({ queryKey: ['admin-payments'] })
  if (paymentId) client.invalidateQueries({ queryKey: ['admin-payment', paymentId] })
  if (reference) {
    client.invalidateQueries({ queryKey: reference.type === 'order' ? ['admin-orders'] : ['admin-bookings'] })
    client.invalidateQueries({
      queryKey: reference.type === 'order' ? ['admin-order', reference.id] : ['admin-booking', reference.id],
    })
  }
  client.invalidateQueries({ queryKey: ['admin-overview'] })
  client.invalidateQueries({ queryKey: ['admin-revenue-summary'] })
  client.invalidateQueries({ queryKey: ['admin-profit'] })
  client.invalidateQueries({ queryKey: ['orders'] })
  client.invalidateQueries({ queryKey: ['bookings'] })
  client.invalidateQueries({ queryKey: ['balance'] })
  client.invalidateQueries({ queryKey: ['earnings'] })
}

/** After an admin adjustment write: refresh the ledger feed, its totals, the
 *  balance sheet + roll-up, the affected creator's balance/earnings and the
 *  overview stats that derive from the immutable ledger. */
export function invalidateFinance(client: QueryClient, creatorId?: string): void {
  client.invalidateQueries({ queryKey: ['admin-transactions'] })
  client.invalidateQueries({ queryKey: ['admin-transactions-totals'] })
  client.invalidateQueries({ queryKey: ['admin-balances'] })
  client.invalidateQueries({ queryKey: ['admin-balances-totals'] })
  client.invalidateQueries({ queryKey: ['admin-overview'] })
  if (creatorId) {
    client.invalidateQueries({ queryKey: ['admin-creator', creatorId] })
    client.invalidateQueries({ queryKey: ['balance'] })
    client.invalidateQueries({ queryKey: ['earnings'] })
    client.invalidateQueries({ queryKey: ['transactions'] })
  }
}

/** After an admin withdrawal write (approve / reject / complete): refresh the
 *  queue lists + the withdrawal detail, its stats and every surface that
 *  derives from the immutable ledger (balances, transactions, earnings) plus
 *  the affected creator's own surfaces (withdrawals/balance/transactions). */
export function invalidateWithdrawals(client: QueryClient, withdrawalId?: string, creatorId?: string): void {
  client.invalidateQueries({ queryKey: ['admin-withdrawals'] })
  if (withdrawalId) client.invalidateQueries({ queryKey: ['admin-withdrawal', withdrawalId] })
  client.invalidateQueries({ queryKey: adminQueryKeys.withdrawalStats })
  client.invalidateQueries({ queryKey: ['admin-balances'] })
  client.invalidateQueries({ queryKey: ['admin-transactions'] })
  client.invalidateQueries({ queryKey: ['admin-overview'] })
  if (creatorId) {
    client.invalidateQueries({ queryKey: ['admin-creator', creatorId] })
    client.invalidateQueries({ queryKey: ['balance'] })
    client.invalidateQueries({ queryKey: ['withdrawals'] })
    client.invalidateQueries({ queryKey: ['transactions'] })
    client.invalidateQueries({ queryKey: ['earnings'] })
  }
}

/** After a reconciliation sweep or a finding resolution: refresh every
 *  findings list (the sweep upserts open rows and re-fires change the open
 *  set) plus the surfaces a resolution can touch — payments, balances, the
 *  ledger feed and the overview stats — since an auto-restore may have
 *  refunded a payment or written an adjustment. */
export function invalidateReconciliation(client: QueryClient): void {
  client.invalidateQueries({ queryKey: ['admin-reconciliation-findings'] })
  client.invalidateQueries({ queryKey: ['admin-payments'] })
  client.invalidateQueries({ queryKey: ['admin-balances'] })
  client.invalidateQueries({ queryKey: ['admin-transactions'] })
  client.invalidateQueries({ queryKey: ['admin-transactions-totals'] })
  client.invalidateQueries({ queryKey: ['admin-withdrawals'] })
  client.invalidateQueries({ queryKey: adminQueryKeys.withdrawalStats })
  client.invalidateQueries({ queryKey: ['admin-overview'] })
}

/** After an AutoDM access review (approve / reject): refresh the queue, its
 *  counters, the reviewed row's audit trail, and the affected creator's own
 *  access snapshot + history (the creator may be sitting on /autodm right now,
 *  and their realtime listener handles the push; this covers the same client). */
export function invalidateAutoDM(client: QueryClient, requestId?: string, creatorId?: string): void {
  client.invalidateQueries({ queryKey: ['admin-autodm-requests'] })
  client.invalidateQueries({ queryKey: queryKeys.adminAutoDMStats })
  if (requestId) {
    client.invalidateQueries({ queryKey: ['admin-autodm-request', requestId] })
    client.invalidateQueries({ queryKey: ['admin-autodm-request-audit', requestId] })
  }
  if (creatorId) {
    client.invalidateQueries({ queryKey: ['autodm-access', creatorId] })
    client.invalidateQueries({ queryKey: ['autodm-history', creatorId] })
    client.invalidateQueries({ queryKey: ['admin-creator', creatorId] })
  }
}

/** After any campaign write (create / update / publish / pause / delete): the
 *  list and the open campaign's detail both derive from `clip_campaigns` plus
 *  the participation and clip tallies the RPCs compute, so refresh the pair.
 *  A create or delete also changes the audit trail, and every campaign write
 *  writes one audit row, so the Audit Log is refreshed here too. A Phase 8
 *  close additionally moves creator money (unlock + lapsed clips), so the
 *  creator-facing lists that feed My campaigns, Earnings and the reward pills
 *  are refreshed here as well - the prefix forms cover their user-keyed keys -
 *  and lapses every pending clip into the review queue, which therefore
 *  refetches its pending filters here too. */
export function invalidateClipCampaigns(client: QueryClient, campaignId?: string): void {
  client.invalidateQueries({ queryKey: ['admin-clip-campaigns'] })
  if (campaignId) client.invalidateQueries({ queryKey: ['admin-clip-campaign', campaignId] })
  if (campaignId) client.invalidateQueries({ queryKey: ['admin-clip-report', campaignId] })
  client.invalidateQueries({ queryKey: ['admin-clip-queue'] })
  client.invalidateQueries({ queryKey: ['admin-audit'] })
  client.invalidateQueries({ queryKey: ['clip-campaigns-browse'] })
  client.invalidateQueries({ queryKey: ['clip-campaigns-mine'] })
  client.invalidateQueries({ queryKey: ['clips-mine'] })
  client.invalidateQueries({ queryKey: ['clips-summary'] })
}

/**
 * After any review action on a clip (claim / release / defer / reject).
 *
 * The queue is invalidated wholesale rather than per filter: a decision can move
 * a clip in or out of ANY filter the admin might be looking at (a reject removes
 * it from `pending` and from `unclaimed`; a claim removes it from `unclaimed`),
 * and predicting which cached pages are affected would be a guess. The queue is
 * one bounded query, so refetching it is cheaper than being wrong.
 *
 * The clip's own detail is refreshed too, because a claim or a decision changes
 * what the open drawer shows. The audit log is refreshed because reject and
 * defer each write an audit row; claim and release deliberately do not.
 */
export function invalidateClipReview(client: QueryClient, clipId?: string): void {
  client.invalidateQueries({ queryKey: ['admin-clip-queue'] })
  if (clipId) client.invalidateQueries({ queryKey: ['admin-clip', clipId] })
  client.invalidateQueries({ queryKey: ['admin-audit'] })
}

/** After the platform settings row changes (fee rates, minimum withdrawal,
 *  pin expiry, retention, operational thresholds): refresh the settings query
 *  key the pricing surfaces and the admin Settings page both read. */
export function invalidateSettings(client: QueryClient): void {
  client.invalidateQueries({ queryKey: ['settings'] })
  client.invalidateQueries({ queryKey: ['admin-profit'] })
}

/** After a creator applies a theme: the storefront they saved plus any public cache of it. */
export function invalidateThemeApply(
  client: QueryClient,
  userId: string | null,
  username: string | null,
): void {
  client.invalidateQueries({ queryKey: ['my-storefront', userId] })
  if (username) {
    client.invalidateQueries({ queryKey: ['storefront', username] })
    client.invalidateQueries({ queryKey: ['storefront-header', username] })
  }
}

// ============================================================================
// Phase 16: realtime table registry (acceptance: registry == publication).
// Every table the admin listener subscribes to is listed here with its exact
// invalidation and optional toast. This single source of truth drives the
// channel wiring, the dev smoke tool readout and the unit tests, and is
// mirrored by the DB publication member set asserted in
// supabase/tests/admin_performance_regression.sql.
//
// Rule: order the invalidation so a full-table event refreshes exactly the
// surfaces that derive from that table's rows — no blanket invalidateAdmin —
// so a change on one watched table never triggers redundant refetches on
// unrelated surfaces (acceptance: no redundant refetches per burst).
// ============================================================================

/** Trailing dedupe window: a burst of events on a table coalesces into one
 *  flush, so each distinct watched table refetches at most once per burst.
 *  Re-exported from the shared realtime batcher so admin and creator windows
 *  can never drift apart. */
export { REALTIME_INVALIDATE_DEDUPE_MS } from '../../../lib/realtimeInvalidate'

export const ADMIN_REALTIME_WATCHED_TABLES = [
  'profiles',
  'withdrawals',
  'ledger_entries',
  'payments',
  'orders',
  'bookings',
  'products',
  'sessions',
  'session_slots',
  'reconciliation_findings',
  'reconciliation_sweeps',
  'platform_settings',
  'autodm_requests',
  'clip_campaigns',
  'clip_campaign_participants',
  'clips',
  'clip_reviews',
  'clip_rewards',
] as const

export type AdminRealtimeTable = (typeof ADMIN_REALTIME_WATCHED_TABLES)[number]

export interface RealtimeRegistration {
  invalidate: (client: QueryClient) => void
  notice: string | null
}

/** A withdrawal write touches every queue/detail/stats surface plus the
 *  creator-side money surfaces we cannot narrow without a creator id on a
 *  full-table event. */
export function invalidateWithdrawalsRealtime(client: QueryClient): void {
  invalidateWithdrawals(client)
  client.invalidateQueries({ queryKey: ['admin-withdrawal'] })
  client.invalidateQueries({ queryKey: ['withdrawals'] })
  client.invalidateQueries({ queryKey: ['balance'] })
  client.invalidateQueries({ queryKey: ['transactions'] })
  client.invalidateQueries({ queryKey: ['earnings'] })
}

/** A ledger write is the financial source of truth: refresh the ledger feed,
 *  totals, balance sheet + rollup, creator detail balances and every
 *  creator-side money surface. */
export function invalidateLedgerRealtime(client: QueryClient): void {
  invalidateFinance(client)
  client.invalidateQueries({ queryKey: ['balance'] })
  client.invalidateQueries({ queryKey: ['transactions'] })
  client.invalidateQueries({ queryKey: ['earnings'] })
}

/** A payment write refreshes the payments surfaces, the linked order/booking
 *  lists + details, creator feeds and the overview/revenue/profit aggregates. */
export function invalidatePaymentRealtime(client: QueryClient): void {
  invalidatePayments(client)
  client.invalidateQueries({ queryKey: ['admin-payment'] })
}

/** An order write refreshes the order lists/cohorts/detail, overview stats,
 *  creator list/detail aggregates (GTV, order counts) and the revenue/profit
 *  aggregates that derive from orders. */
export function invalidateOrderRealtime(client: QueryClient): void {
  client.invalidateQueries({ queryKey: ['admin-orders'] })
  client.invalidateQueries({ queryKey: ['admin-order'] })
  client.invalidateQueries({ queryKey: ['admin-order-cohorts'] })
  client.invalidateQueries({ queryKey: ['admin-overview'] })
  client.invalidateQueries({ queryKey: ['admin-creators'] })
  client.invalidateQueries({ queryKey: ['admin-creator'] })
  client.invalidateQueries({ queryKey: ['admin-revenue-summary'] })
  client.invalidateQueries({ queryKey: ['admin-profit'] })
  client.invalidateQueries({ queryKey: ['orders'] })
}

/** A booking write refreshes the booking lists/detail, overview stats, creator
 *  list/detail aggregates and the revenue/profit aggregates. */
export function invalidateBookingRealtime(client: QueryClient): void {
  client.invalidateQueries({ queryKey: ['admin-bookings'] })
  client.invalidateQueries({ queryKey: ['admin-booking'] })
  client.invalidateQueries({ queryKey: ['admin-overview'] })
  client.invalidateQueries({ queryKey: ['admin-creators'] })
  client.invalidateQueries({ queryKey: ['admin-creator'] })
  client.invalidateQueries({ queryKey: ['admin-revenue-summary'] })
  client.invalidateQueries({ queryKey: ['admin-profit'] })
  client.invalidateQueries({ queryKey: ['bookings'] })
}

/** A catalogue write (product/session/slot) refreshes the catalogue lists +
 *  details, the overview stats and every public storefront surface. */
/** A profile row moved (suspension, role, visibility, payout details). A
 *  full-table event carries no creator id, so refresh the creator directory +
 *  detail surfaces and the overview rollup that counts them. */
export function invalidateCreatorRealtime(client: QueryClient): void {
  client.invalidateQueries({ queryKey: ['admin-creators'] })
  client.invalidateQueries({ queryKey: ['admin-creator'] })
  client.invalidateQueries({ queryKey: ['admin-creator-audit'] })
  client.invalidateQueries({ queryKey: ['admin-creator-clips'] })
  client.invalidateQueries({ queryKey: ['admin-overview'] })
}

/** A catalogue write (product/session/slot) refreshes the admin catalogue, ... */
export function invalidateCatalogueRealtime(client: QueryClient): void {
  client.invalidateQueries({ queryKey: ['admin-products'] })
  client.invalidateQueries({ queryKey: ['admin-product'] })
  client.invalidateQueries({ queryKey: ['admin-sessions'] })
  client.invalidateQueries({ queryKey: ['admin-session'] })
  client.invalidateQueries({ queryKey: ['admin-overview'] })
  client.invalidateQueries({ queryKey: ['products'] })
  client.invalidateQueries({ queryKey: ['sessions'] })
  client.invalidateQueries({ queryKey: ['storefront'] })
  client.invalidateQueries({ queryKey: ['storefront-header'] })
}

/** An AutoDM request write refreshes the queue, its counters and each request's
 *  audit trail. The creator-side keys are keyed by user id, which a full-table
 *  event does not carry, so they are covered by the creator's own realtime
 *  listener rather than a blanket creator invalidation here. */
export function invalidateAutoDMRealtime(client: QueryClient): void {
  client.invalidateQueries({ queryKey: ['admin-autodm-requests'] })
  client.invalidateQueries({ queryKey: ['admin-autodm-request'] })
  client.invalidateQueries({ queryKey: ['admin-autodm-request-audit'] })
  client.invalidateQueries({ queryKey: queryKeys.adminAutoDMStats })
}

/** A campaign write refreshes the campaign list/detail/report and every
 *  creator browse/mine surface that derives from campaigns. The report is a
 *  snapshot, but a stale report is worse than a refetch: the tab regenerates
 *  its own "generated at" line on refetch. */
export function invalidateClipCampaignsRealtime(client: QueryClient): void {
  client.invalidateQueries({ queryKey: ['admin-clip-campaigns'] })
  client.invalidateQueries({ queryKey: ['admin-clip-campaign'] })
  client.invalidateQueries({ queryKey: ['admin-clip-report'] })
  client.invalidateQueries({ queryKey: ['clip-campaigns-browse'] })
  client.invalidateQueries({ queryKey: ['clip-campaigns-mine'] })
}

/** A participation write refreshes the admin detail (the Participants tab
 *  lives there) and the creator's own My-campaigns tab. */
export function invalidateClipParticipantsRealtime(client: QueryClient): void {
  client.invalidateQueries({ queryKey: ['admin-clip-campaign'] })
  client.invalidateQueries({ queryKey: ['clip-campaigns-mine'] })
}

/** A clip write refreshes the admin queue + clip detail and the creator's own
 *  clips list/history. */
export function invalidateClipsRealtime(client: QueryClient): void {
  client.invalidateQueries({ queryKey: ['admin-clip-queue'] })
  client.invalidateQueries({ queryKey: ['admin-clip'] })
  client.invalidateQueries({ queryKey: ['clips-mine'] })
  client.invalidateQueries({ queryKey: ['clip-history'] })
}

/** A review-trail write refreshes the same surfaces a clip write does: the
 *  trail renders inside the admin clip detail and inside the creator's own
 *  clip history. */
export function invalidateClipReviewsRealtime(client: QueryClient): void {
  invalidateClipsRealtime(client)
}

/** A reward write refreshes the admin campaign figures (earned/locked) and
 *  every creator money surface: the ledger feed shows the clip_reward row,
 *  the balance derives from it, and the earnings header reads the summary. */
export function invalidateClipRewardsRealtime(client: QueryClient): void {
  client.invalidateQueries({ queryKey: ['admin-clip-campaign'] })
  client.invalidateQueries({ queryKey: ['admin-clip-report'] })
  client.invalidateQueries({ queryKey: ['clips-mine'] })
  client.invalidateQueries({ queryKey: ['clips-summary'] })
  client.invalidateQueries({ queryKey: ['balance'] })
  client.invalidateQueries({ queryKey: ['transactions'] })
  client.invalidateQueries({ queryKey: ['earnings'] })
}

/** Watched table -> exact invalidation + optional notice. Keys must equal the
 *  supabase_realtime publication member set (SQL regression asserts equality). */
export const adminRealtimeRegistry: Record<AdminRealtimeTable, RealtimeRegistration> = {
  profiles: { invalidate: invalidateCreatorRealtime, notice: null },
  withdrawals: { invalidate: invalidateWithdrawalsRealtime, notice: 'A withdrawal request just updated.' },
  ledger_entries: { invalidate: invalidateLedgerRealtime, notice: 'Ledger activity just updated.' },
  payments: { invalidate: invalidatePaymentRealtime, notice: 'A payment just updated.' },
  orders: { invalidate: invalidateOrderRealtime, notice: 'An order just updated.' },
  bookings: { invalidate: invalidateBookingRealtime, notice: 'A booking just updated.' },
  products: { invalidate: invalidateCatalogueRealtime, notice: 'A product just updated.' },
  sessions: { invalidate: invalidateCatalogueRealtime, notice: 'A session just updated.' },
  session_slots: { invalidate: invalidateCatalogueRealtime, notice: 'A session slot just updated.' },
  reconciliation_findings: { invalidate: invalidateReconciliation, notice: 'A reconciliation finding just updated.' },
  reconciliation_sweeps: { invalidate: invalidateReconciliation, notice: 'A reconciliation sweep just ran.' },
  platform_settings: { invalidate: invalidateSettings, notice: null },
  autodm_requests: { invalidate: invalidateAutoDMRealtime, notice: 'An AutoDM request just updated.' },
  clip_campaigns: { invalidate: invalidateClipCampaignsRealtime, notice: 'A clipping campaign just updated.' },
  clip_campaign_participants: { invalidate: invalidateClipParticipantsRealtime, notice: 'A campaign participation just updated.' },
  clips: { invalidate: invalidateClipsRealtime, notice: 'A clip submission just updated.' },
  clip_reviews: { invalidate: invalidateClipReviewsRealtime, notice: 'A clip review just updated.' },
  clip_rewards: { invalidate: invalidateClipRewardsRealtime, notice: 'Clipping earnings just updated.' },
}