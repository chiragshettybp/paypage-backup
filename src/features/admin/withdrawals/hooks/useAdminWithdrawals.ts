import { keepPreviousData, useMutation, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query'
import { toast } from '@heroui/react'
import { queryKeys } from '../../../../lib/queryClient'
import {
  completeWithdrawal,
  fetchAdminWithdrawals,
  reviewWithdrawal,
  type ReviewWithdrawalAction,
  type ReviewWithdrawalResult,
} from '../../../../lib/api'
import type { AdminWithdrawal, Paged } from '../../../../lib/types'

export type AdminWithdrawalFilter = 'all' | 'pending' | 'approved' | 'completed' | 'rejected'

export function useAdminWithdrawals(
  status: AdminWithdrawalFilter,
  page: number,
): UseQueryResult<Paged<AdminWithdrawal>, Error> {
  return useQuery({
    queryKey: queryKeys.adminWithdrawals(status, page),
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
    queryKey: queryKeys.adminWithdrawalStats,
    queryFn: async (): Promise<WithdrawalStats> => {
      const [pending, approved] = await Promise.all([
        fetchAdminWithdrawals('pending', 0, 500),
        fetchAdminWithdrawals('approved', 0, 500),
      ])
      const sum = (rows: { amount: number }[]) => rows.reduce((total, row) => total + Number(row.amount), 0)
      return {
        pendingCount: pending.total,
        pendingAmount: sum(pending.rows),
        approvedCount: approved.total,
        approvedAmount: sum(approved.rows),
      }
    },
  })
}

function invalidateAdmin(client: ReturnType<typeof useQueryClient>) {
  client.invalidateQueries({ queryKey: ['admin-withdrawals'] })
  client.invalidateQueries({ queryKey: queryKeys.adminWithdrawalStats })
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
