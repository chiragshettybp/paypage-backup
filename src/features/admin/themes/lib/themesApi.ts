import { PAGE_SIZE } from '../../../../lib/api'
import { supabase } from '../../../../lib/supabase'
import { adminRpcError } from '../../lib/errors'
import type {
  AdminTheme,
  AdminThemeDetail,
  ApplyThemeResult,
  GetThemeResult,
  Paged,
  PublishedTheme,
  ThemeSaveInput,
  ThemeWriteResult,
} from './themesTypes'
import type { ThemeStatus } from './themesTypes'

export async function fetchAdminThemes(input: {
  search?: string
  status?: ThemeStatus | 'all'
  page?: number
  pageSize?: number
}): Promise<Paged<AdminTheme>> {
  const pageSize = input.pageSize ?? PAGE_SIZE
  const page = input.page ?? 0
  const { data, error } = await supabase.rpc('admin_themes', {
    p_search: input.search?.trim() || null,
    p_status: input.status ?? 'all',
    p_limit: pageSize,
    p_offset: page * pageSize,
  })
  if (error) throw adminRpcError(error)
  const rows = (data ?? []) as AdminTheme[]
  return { rows, total: Number(rows[0]?.total_count ?? 0) }
}

export async function fetchAdminTheme(id: string): Promise<GetThemeResult> {
  const { data, error } = await supabase.rpc('get_storefront_theme', { p_id: id })
  if (error) throw adminRpcError(error)
  const result = data as AdminThemeDetail
  if (!result?.ok) throw adminRpcError((result as { error?: string }).error ?? 'theme_not_found')
  return result
}

export async function adminSaveTheme(input: ThemeSaveInput & { pin_token: string | null }): Promise<ThemeWriteResult> {
  const { data, error } = await supabase.rpc('admin_save_theme', {
    p_id: input.id,
    p_name: input.name,
    p_description: input.description ?? '',
    p_theme_config: input.theme_config ?? null,
    p_thumbnail_url: input.thumbnail_url ?? null,
    p_status: input.status ?? 'draft',
    p_pin_token: input.pin_token,
  })
  if (error) throw adminRpcError(error)
  const result = data as ThemeWriteResult
  if (!result?.ok) {
    if (result?.error === 'invalid_theme_config' && Array.isArray(result?.errors?.errors)) {
      const list = result.errors.errors
      const preview = list.slice(0, 3).join(' · ')
      const suffix = list.length > 3 ? ` (and ${list.length - 3} more)` : ''
      throw new Error(`Theme config needs fixes: ${preview}${suffix}`)
    }
    throw adminRpcError(result?.error)
  }
  return result
}

export async function adminDuplicateTheme(id: string, pin_token: string | null): Promise<ThemeWriteResult> {
  const { data, error } = await supabase.rpc('admin_duplicate_theme', { p_id: id, p_pin_token: pin_token })
  if (error) throw adminRpcError(error)
  const result = data as ThemeWriteResult
  if (!result?.ok) throw adminRpcError(result?.error)
  return result
}

export async function adminPublishTheme(id: string, pin_token: string | null): Promise<ThemeWriteResult> {
  const { data, error } = await supabase.rpc('admin_publish_theme', { p_id: id, p_pin_token: pin_token })
  if (error) throw adminRpcError(error)
  const result = data as ThemeWriteResult
  if (!result?.ok) throw adminRpcError(result?.error)
  return result
}

export async function adminSetThemeStatus(
  id: string,
  status: ThemeStatus,
  pin_token: string | null,
): Promise<ThemeWriteResult> {
  const { data, error } = await supabase.rpc('admin_set_theme_status', {
    p_id: id,
    p_status: status,
    p_pin_token: pin_token,
  })
  if (error) throw adminRpcError(error)
  const result = data as ThemeWriteResult
  if (!result?.ok) throw adminRpcError(result?.error)
  return result
}

/** Creator-facing read: every published theme, newest first (Theme Library modal). */
export async function fetchPublishedThemes(): Promise<PublishedTheme[]> {
  const { data, error } = await supabase.rpc('list_published_themes')
  if (error) throw adminRpcError(error)
  return (data ?? []) as PublishedTheme[]
}

/** Creator write: copy-on-apply of the whitelisted theming tokens into the caller's storefront. */
export async function creatorApplyTheme(themeId: string): Promise<ApplyThemeResult> {
  const { data, error } = await supabase.rpc('creator_apply_theme', { p_theme_id: themeId })
  if (error) throw adminRpcError(error)
  const result = data as ApplyThemeResult
  if (!result?.ok) throw adminRpcError(result?.error)
  return result
}