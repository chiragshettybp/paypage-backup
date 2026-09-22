import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  type UseQueryResult,
} from '@tanstack/react-query'
import { toast } from '@heroui/react'
import {
  adminAddAdjustment,
  fetchAdminBalances,
  fetchAdminBalancesTotals,
  fetchAdminTransactions,
  fetchAdminTransactionsTotals,
} from '../../lib/api'
import { adminQueryKeys, invalidateFinance } from '../../lib/invalidation'
import { useAdminPin } from '../../pin/context/AdminPinProvider'
import type {
  AdminBalanceRow,
  AdminBalancesTotalsJson,
  AdminTransactionRow,
  AdminTransactionsTotalsJson,
  AdjustmentWriteResult,
  Paged,
} from '../../lib/types'

export function useAdminTransactions(
  type: string,
  from: string | null,
  to: string | null,
  search: string,
  page: number,
): UseQueryResult<Paged<AdminTransactionRow>, Error> {
  return useQuery({
    queryKey: adminQueryKeys.transactions(type, from, to, search, page),
    queryFn: () => fetchAdminTransactions({ type, from, to, search, page }),
    placeholderData: keepPreviousData,
  })
}

/** Derived platform totals over the exact ledger filter set (synced with the feed). */
export function useAdminTransactionsTotals(
  type: string,
  from: string | null,
  to: string | null,
  search: string,
): UseQueryResult<AdminTransactionsTotalsJson, Error> {
  return useQuery({
    queryKey: adminQueryKeys.transactionsTotals(type, from, to, search),
    queryFn: () => fetchAdminTransactionsTotals({ type, from, to, search }),
    placeholderData: keepPreviousData,
  })
}

export function useAdminBalances(
  sort: string,
  search: string,
  page: number,
): UseQueryResult<Paged<AdminBalanceRow>, Error> {
  return useQuery({
    queryKey: adminQueryKeys.balances(sort, search, page),
    queryFn: () => fetchAdminBalances({ sort, search, page }),
    placeholderData: keepPreviousData,
  })
}

export function useAdminBalancesTotals(): UseQueryResult<AdminBalancesTotalsJson, Error> {
  return useQuery({
    queryKey: adminQueryKeys.balancesTotals,
    queryFn: () => fetchAdminBalancesTotals(),
  })
}

interface AdjustmentInput {
  creator_id: string
  amount: number
  reason: string
}

/** FIN-class writer: a signed balance correction. PIN session is required and
 *  is prompted via the shared Admin PIN modal if no token is active yet. */
export function useAdminAddAdjustment() {
  const client = useQueryClient()
  const pin = useAdminPin()
  const mutation = useMutation({
    mutationFn: (input: AdjustmentInput & { pin_token: string }) =>
      adminAddAdjustment({
        creator_id: input.creator_id,
        amount: input.amount,
        reason: input.reason,
        pin_token: input.pin_token,
      }),
    onSuccess: (result: AdjustmentWriteResult) => {
      if (result.ok && result.creator_id) {
        toast.success('Adjustment recorded against the ledger.')
        invalidateFinance(client, result.creator_id)
      }
    },
    onError: (error: Error) => {
      toast.danger(error.message)
    },
  })

  async function run(input: AdjustmentInput): Promise<AdjustmentWriteResult | null> {
    let token = pin.token
    if (!token || !pin.hasValidToken) {
      token = await pin.waitForUnlock()
    }
    if (!token) return null
    const result = await mutation.mutateAsync({ pin_token: token, ...input })
    return result
  }

  return { run, isPending: mutation.isPending }
}