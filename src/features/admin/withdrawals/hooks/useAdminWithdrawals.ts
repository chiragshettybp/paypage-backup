import { keepPreviousData, useMutation, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query'
import { toast } from '@heroui/react'
import {
  completeWithdrawal,
  fetchAdminWithdrawalStats,
  fetchAdminWithdrawals,
  reviewWithdrawal,
} from '../../lib/api'
import { adminQueryKeys, invalidateAdmin } from '../../lib/invalidation'
import type {
  AdminWithdrawal,
  Paged,
  ReviewWithdrawalAction,
  ReviewWithdrawalResult,
} from '../../lib/types'

export type AdminWithdrawalFilter = 'all' | 'pending' | 'approved' | 'completed' | 'rejected'

export function useAdminWithdrawals(
  status: AdminWithdrawalFilter,
  page: number,
): UseQueryResult<Paged<AdminWithdrawal>, Error> {
  return useQuery({
    queryKey: adminQueryKeys.withdrawals(status, page),
    queryFn: () => fetchAdminWithdrawals(status === 'all' ? null : status, page),
    placeholderData: keepPreviousData,
  })
}

export interface WithdrawalStats {
  pendingCount: number
  pendingAmount: number
  approvedCount: number
  approvedAmount: number
}

export function useAdminWithdrawalStats(): UseQueryResult<WithdrawalStats, Error> {
  return useQuery({
    queryKey: adminQueryKeys.withdrawalStats,
    queryFn: async (): Promise<WithdrawalStats> => {
      const stats = await fetchAdminWithdrawalStats()
      return {
        pendingCount: stats.pending.count,
        pendingAmount: stats.pending.amount,
        approvedCount: stats.approved.count,
        approvedAmount: stats.approved.amount,
      }
    },
  })
}

export function useReviewWithdrawal() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (input: { withdrawal_id: string; action: ReviewWithdrawalAction; reason?: string }) =>
      reviewWithdrawal(input),
    onSuccess: (result: ReviewWithdrawalResult, input: { withdrawal_id: string; action: ReviewWithdrawalAction; reason?: string }) => {
      if (result.unchanged) {
        toast.warning('This request was already reviewed.')
      } else if (input.action === 'approve') {
        toast.success('Withdrawal approved. Send the money, then mark it completed.')
      } else {
        toast.success('Withdrawal rejected. The amount was restored to the creator’s balance.')
      }
      invalidateAdmin(client)
    },
    onError: (error: Error) => {
      toast.danger(error.message)
    },
  })
}

export function useCompleteWithdrawal() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (input: { withdrawal_id: string; reference_id: string }) => completeWithdrawal(input),
    onSuccess: (result: ReviewWithdrawalResult) => {
      if (result.unchanged) {
        toast.warning('This withdrawal was already completed.')
      } else {
        toast.success('Withdrawal marked as completed.')
      }
      invalidateAdmin(client)
    },
    onError: (error: Error) => {
      toast.danger(error.message)
    },
  })
}
