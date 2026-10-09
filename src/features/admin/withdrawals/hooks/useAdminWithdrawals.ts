import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  type UseQueryResult,
} from '@tanstack/react-query'
import { toast } from '@heroui/react'
import {
  adminCompleteWithdrawal,
  adminReviewWithdrawal,
  fetchAdminWithdrawal,
  fetchAdminWithdrawalStats,
  fetchAdminWithdrawals,
} from '../../lib/api'
import { adminQueryKeys, invalidateWithdrawals } from '../../lib/invalidation'
import { useAdminPin } from '../../pin/context/AdminPinProvider'
import type {
  AdminWithdrawal,
  AdminWithdrawalDetail,
  AdminWithdrawalStatsJson,
  Paged,
  ReviewWithdrawalAction,
  WithdrawalWriteResult,
} from '../../lib/types'

export interface WithdrawalsFetch {
  search: string
  status: string
  from: string | null
  to: string | null
  page: number
}

export function useAdminWithdrawals(
  search: string,
  status: string,
  from: string | null,
  to: string | null,
  page: number,
): UseQueryResult<Paged<AdminWithdrawal>, Error> {
  return useQuery({
    queryKey: adminQueryKeys.withdrawals(search, status, from, to, page),
    queryFn: () =>
      fetchAdminWithdrawals({
        search,
        status: status === 'all' ? null : status,
        from,
        to,
        page,
      }),
    placeholderData: keepPreviousData,
  })
}

/** Withdrawal detail is a money screen: poll every 15 s so a concurrent
 *  review/complete by another admin appears within a short window. Returns
 *  null when the withdrawal no longer exists (the page renders EmptyState). */
export function useAdminWithdrawal(id: string): UseQueryResult<AdminWithdrawalDetail | null, Error> {
  return useQuery({
    queryKey: adminQueryKeys.withdrawal(id),
    queryFn: () => fetchAdminWithdrawal(id),
    enabled: Boolean(id),
    refetchInterval: 15_000,
  })
}

export function useAdminWithdrawalStats(): UseQueryResult<AdminWithdrawalStatsJson, Error> {
  return useQuery({
    queryKey: adminQueryKeys.withdrawalStats,
    queryFn: fetchAdminWithdrawalStats,
  })
}

interface ReviewInput {
  withdrawal_id: string
  action: ReviewWithdrawalAction
  reason?: string | null
}

function toastReviewResult(result: WithdrawalWriteResult, action: ReviewWithdrawalAction) {
  if (result.unchanged) {
    toast.warning('No change — this was already applied.')
    return
  }
  if (action === 'approve') {
    toast.success('Withdrawal approved. Send the money, then mark it completed.')
  } else {
    toast.success('Withdrawal rejected. The amount was restored to the creator’s balance.')
  }
}

/** PIN-gated approve/reject. The typed-confirm happens in the UI first; this
 *  only guarantees a fresh PIN token (opening the modal if needed). */
export function useAdminReviewWithdrawal() {
  const client = useQueryClient()
  const pin = useAdminPin()
  const mutation = useMutation({
    mutationFn: (input: ReviewInput & { pin_token: string | null }) => adminReviewWithdrawal(input),
    onSuccess: (result: WithdrawalWriteResult, input: ReviewInput & { pin_token: string | null }) => {
      toastReviewResult(result, input.action)
      invalidateWithdrawals(client, input.withdrawal_id)
    },
    onError: (error: Error) => {
      toast.danger(error.message)
    },
  })

  return {
    run: async (input: ReviewInput) => {
      try {
        await pin.waitForUnlock()
      } catch {
        return // dismissed — silent cancel
      }
      mutation.mutate({ pin_token: null, ...input })
    },
    isPending: mutation.isPending,
  }
}

export function useAdminCompleteWithdrawal() {
  const client = useQueryClient()
  const pin = useAdminPin()
  const mutation = useMutation({
    mutationFn: (input: { withdrawal_id: string; reference_id: string; pin_token: string | null }) =>
      adminCompleteWithdrawal(input),
    onSuccess: (result: WithdrawalWriteResult, input: { withdrawal_id: string; reference_id: string; pin_token: string | null }) => {
      if (result.unchanged) {
        toast.warning('No change — this was already applied.')
      } else {
        toast.success('Withdrawal marked as completed.')
      }
      invalidateWithdrawals(client, input.withdrawal_id)
    },
    onError: (error: Error) => {
      toast.danger(error.message)
    },
  })

  return {
    run: async (input: { withdrawal_id: string; reference_id: string }) => {
      try {
        await pin.waitForUnlock()
      } catch {
        return // dismissed — silent cancel
      }
      mutation.mutate({ pin_token: null, ...input })
    },
    isPending: mutation.isPending,
  }
}