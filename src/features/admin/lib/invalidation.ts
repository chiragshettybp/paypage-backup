import type { QueryClient } from '@tanstack/react-query'
import { queryKeys } from '../../../lib/queryClient'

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
} as const

const invalidationExact: readonly (readonly string[])[] = [
  queryKeys.adminWithdrawalStats,
  queryKeys.adminBalancesTotals,
  queryKeys.publishedThemes,
]

const invalidationPrefixes: readonly (readonly string[])[] = [
  ['admin-withdrawals'],
  ['admin-withdrawal'],
  ['admin-overview'],
  ['admin-creators'],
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
]

export function invalidateAdmin(client: QueryClient): void {
  for (const key of invalidationExact) client.invalidateQueries({ queryKey: key })
  for (const prefix of invalidationPrefixes) client.invalidateQueries({ queryKey: prefix })
}

export function invalidateCreator(client: QueryClient, creatorId: string): void {
  client.invalidateQueries({ queryKey: ['admin-creators'] })
  client.invalidateQueries({ queryKey: ['admin-creator', creatorId] })
  client.invalidateQueries({ queryKey: ['admin-creator-audit', creatorId] })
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