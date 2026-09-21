import { PAGE_SIZE } from '../../../lib/api'
import { supabase } from '../../../lib/supabase'
import { adminRpcError } from './errors'
import type {
  AdminPlatformStats,
  AdminWithdrawal,
  AdminWithdrawalStatsJson,
  Paged,
  ReviewWithdrawalAction,
  ReviewWithdrawalResult,
} from './types'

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
  if (error) throw adminRpcError(error)
  const result = data as ReviewWithdrawalResult
  if (!result?.ok) throw adminRpcError(result?.error)
  return result
}

export async function completeWithdrawal(input: {
  withdrawal_id: string
  reference_id: string
}): Promise<ReviewWithdrawalResult> {
  const { data, error } = await supabase.rpc('complete_withdrawal', {
    p_withdrawal_id: input.withdrawal_id,
    p_reference_id: input.reference_id,
  })
  if (error) throw adminRpcError(error)
  const result = data as ReviewWithdrawalResult
  if (!result?.ok) throw adminRpcError(result?.error)
  return result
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
  if (error) throw adminRpcError(error)
  const rows = (data ?? []) as AdminWithdrawal[]
  return { rows, total: Number(rows[0]?.total_count ?? 0) }
}

export async function fetchAdminWithdrawalStats(): Promise<AdminWithdrawalStatsJson> {
  const { data, error } = await supabase.rpc('admin_withdrawal_stats')
  if (error) throw adminRpcError(error)
  return data as AdminWithdrawalStatsJson
}

export async function fetchAdminPlatformStats(from: string, to: string): Promise<AdminPlatformStats> {
  const { data, error } = await supabase.rpc('admin_platform_stats', { p_from: from, p_to: to })
  if (error) throw adminRpcError(error)
  return data as AdminPlatformStats
}