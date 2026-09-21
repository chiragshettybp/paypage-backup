import type { QueryClient } from '@tanstack/react-query'
import { queryKeys } from '../../../lib/queryClient'

export const adminQueryKeys = {
  withdrawals: (status: string, page: number) => queryKeys.adminWithdrawals(status, page),
  withdrawalStats: queryKeys.adminWithdrawalStats,
  overview: (from: string, to: string) => queryKeys.adminOverview(from, to),
} as const

const invalidationExact: readonly (readonly string[])[] = [queryKeys.adminWithdrawalStats]

const invalidationPrefixes: readonly (readonly string[])[] = [['admin-withdrawals'], ['admin-overview']]

export function invalidateAdmin(client: QueryClient): void {
  for (const key of invalidationExact) client.invalidateQueries({ queryKey: key })
  for (const prefix of invalidationPrefixes) client.invalidateQueries({ queryKey: prefix })
}