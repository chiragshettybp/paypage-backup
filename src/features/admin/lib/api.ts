import { PAGE_SIZE } from '../../../lib/api'
import { supabase } from '../../../lib/supabase'
import { adminRpcError } from './errors'
import type {
  AdminCreator,
  AdminCreatorAuditRow,
  AdminCreatorDetail,
  AdminPlatformStats,
  AdminProduct,
  AdminProductDetail,
  AdminSession,
  AdminSessionDetail,
  AdminWithdrawal,
  AdminWithdrawalStatsJson,
  CatalogueWriteResult,
  CreatorWriteResult,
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

export async function fetchAdminCreators(input: {
  search?: string
  status?: string
  role?: string
  page?: number
  pageSize?: number
}): Promise<Paged<AdminCreator>> {
  const pageSize = input.pageSize ?? PAGE_SIZE
  const page = input.page ?? 0
  const { data, error } = await supabase.rpc('admin_creators', {
    p_search: input.search?.trim() || null,
    p_status: input.status ?? 'all',
    p_role: input.role?.trim() || null,
    p_limit: pageSize,
    p_offset: page * pageSize,
  })
  if (error) throw adminRpcError(error)
  const rows = (data ?? []) as AdminCreator[]
  return { rows, total: Number(rows[0]?.total_count ?? 0) }
}

export async function fetchAdminCreator(id: string): Promise<AdminCreatorDetail> {
  const { data, error } = await supabase.rpc('admin_creator', { p_id: id })
  if (error) throw adminRpcError(error)
  return data as AdminCreatorDetail
}

export async function fetchAdminCreatorAudit(
  userId: string,
  page = 0,
  pageSize = PAGE_SIZE,
): Promise<Paged<AdminCreatorAuditRow>> {
  const { data, error } = await supabase.rpc('admin_creator_audit', {
    p_user_id: userId,
    p_limit: pageSize,
    p_offset: page * pageSize,
  })
  if (error) throw adminRpcError(error)
  const rows = (data ?? []) as AdminCreatorAuditRow[]
  return { rows, total: Number(rows[0]?.total_count ?? 0) }
}

export async function adminSetCreatorStatus(input: {
  user_id: string
  is_suspended: boolean
  pin_token: string
}): Promise<CreatorWriteResult> {
  const { data, error } = await supabase.rpc('admin_set_creator_status', {
    p_user_id: input.user_id,
    p_is_suspended: input.is_suspended,
    p_pin_token: input.pin_token,
  })
  if (error) throw adminRpcError(error)
  const result = data as CreatorWriteResult
  if (!result?.ok) throw adminRpcError(result?.error)
  return result
}

export async function adminSetRole(input: {
  user_id: string
  role: string
  pin_token: string
}): Promise<CreatorWriteResult> {
  const { data, error } = await supabase.rpc('admin_set_role', {
    p_user_id: input.user_id,
    p_role: input.role,
    p_pin_token: input.pin_token,
  })
  if (error) throw adminRpcError(error)
  const result = data as CreatorWriteResult
  if (!result?.ok) throw adminRpcError(result?.error)
  return result
}

export async function adminSetStorefrontVisible(input: {
  user_id: string
  visible: boolean
  pin_token: string
}): Promise<CreatorWriteResult> {
  const { data, error } = await supabase.rpc('admin_set_storefront_visible', {
    p_user_id: input.user_id,
    p_visible: input.visible,
    p_pin_token: input.pin_token,
  })
  if (error) throw adminRpcError(error)
  const result = data as CreatorWriteResult
  if (!result?.ok) throw adminRpcError(result?.error)
  return result
}

export async function fetchAdminProducts(input: {
  search?: string
  status?: string
  priceMin?: number | null
  priceMax?: number | null
  page?: number
  pageSize?: number
}): Promise<Paged<AdminProduct>> {
  const pageSize = input.pageSize ?? PAGE_SIZE
  const page = input.page ?? 0
  const { data, error } = await supabase.rpc('admin_products', {
    p_search: input.search?.trim() || null,
    p_status: input.status ?? 'all',
    p_creator: null,
    p_price_min: input.priceMin ?? null,
    p_price_max: input.priceMax ?? null,
    p_limit: pageSize,
    p_offset: page * pageSize,
  })
  if (error) throw adminRpcError(error)
  const rows = (data ?? []) as AdminProduct[]
  return { rows, total: Number(rows[0]?.total_count ?? 0) }
}

export async function fetchAdminProduct(id: string): Promise<AdminProductDetail> {
  const { data, error } = await supabase.rpc('admin_product', { p_id: id })
  if (error) throw adminRpcError(error)
  return data as AdminProductDetail
}

export async function fetchAdminSessions(input: {
  search?: string
  status?: string
  page?: number
  pageSize?: number
}): Promise<Paged<AdminSession>> {
  const pageSize = input.pageSize ?? PAGE_SIZE
  const page = input.page ?? 0
  const { data, error } = await supabase.rpc('admin_sessions', {
    p_search: input.search?.trim() || null,
    p_status: input.status ?? 'all',
    p_creator: null,
    p_limit: pageSize,
    p_offset: page * pageSize,
  })
  if (error) throw adminRpcError(error)
  const rows = (data ?? []) as AdminSession[]
  return { rows, total: Number(rows[0]?.total_count ?? 0) }
}

export async function fetchAdminSession(id: string): Promise<AdminSessionDetail> {
  const { data, error } = await supabase.rpc('admin_session', { p_id: id })
  if (error) throw adminRpcError(error)
  return data as AdminSessionDetail
}

export async function adminModerateProduct(input: {
  product_id: string
  status?: string | null
  is_featured?: boolean | null
  is_bestseller?: boolean | null
  pin_token: string
}): Promise<CatalogueWriteResult> {
  const { data, error } = await supabase.rpc('admin_moderate_product', {
    p_product_id: input.product_id,
    p_status: input.status ?? null,
    p_is_featured: input.is_featured ?? null,
    p_is_bestseller: input.is_bestseller ?? null,
    p_pin_token: input.pin_token,
  })
  if (error) throw adminRpcError(error)
  const result = data as CatalogueWriteResult
  if (!result?.ok) throw adminRpcError(result?.error)
  return result
}

export async function adminModerateSession(input: {
  session_id: string
  status?: string | null
  is_featured?: boolean | null
  is_bestseller?: boolean | null
  pin_token: string
}): Promise<CatalogueWriteResult> {
  const { data, error } = await supabase.rpc('admin_moderate_session', {
    p_session_id: input.session_id,
    p_status: input.status ?? null,
    p_is_featured: input.is_featured ?? null,
    p_is_bestseller: input.is_bestseller ?? null,
    p_pin_token: input.pin_token,
  })
  if (error) throw adminRpcError(error)
  const result = data as CatalogueWriteResult
  if (!result?.ok) throw adminRpcError(result?.error)
  return result
}