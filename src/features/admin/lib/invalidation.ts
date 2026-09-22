import type { QueryClient } from '@tanstack/react-query'
import { queryKeys } from '../../../lib/queryClient'

export const adminQueryKeys = {
  withdrawals: (status: string, page: number) => queryKeys.adminWithdrawals(status, page),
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
} as const

const invalidationExact: readonly (readonly string[])[] = [
  queryKeys.adminWithdrawalStats,
  queryKeys.publishedThemes,
]

const invalidationPrefixes: readonly (readonly string[])[] = [
  ['admin-withdrawals'],
  ['admin-overview'],
  ['admin-creators'],
  ['admin-products'],
  ['admin-sessions'],
  ['admin-themes'],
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