import type { StorefrontConfig } from '../../../../lib/types'

export type { Paged } from '../../../../lib/types'

export type ThemeStatus = 'draft' | 'published' | 'archived'
export type ThemeStatusFilter = 'all' | ThemeStatus

/**
 * RPC contract (server-shaped wire types, snake_case):
 * - `admin_themes(p_search, p_status, p_limit, p_offset)` returns a
 *   `{ rows, total_count }`-style set; rows also embed `used_by` (number of
 *   creator storefronts that applied the theme) and the `created_by_username`.
 * - `theme_config` is stored as a normalized `StorefrontConfig`-shaped JSON
 *   blob; the admin list returns it verbatim so the library card can render a
 *   token swatch and the workspace can re-open a draft.
 */

export interface AdminTheme {
  id: string
  name: string
  description: string
  thumbnail_url: string | null
  theme_config: StorefrontConfig | null
  status: ThemeStatus
  created_by: string | null
  created_by_username: string | null
  used_by: number
  created_at: string
  updated_at: string
  total_count: number
}

export interface GetThemeResult {
  ok: true
  id: string
  name: string
  description: string
  thumbnail_url: string | null
  theme_config: StorefrontConfig
  status: ThemeStatus
  created_by: string | null
  created_by_username: string | null
  used_by: number
  created_at: string
  updated_at: string
}

export type AdminThemeDetail =
  | GetThemeResult
  | { ok: false; error: string }

export interface ThemeWriteResult {
  ok: boolean
  id?: string
  name?: string
  source_id?: string
  status?: ThemeStatus
  created?: boolean
  unchanged?: boolean
  error?: string
  /** `invalid_theme_config` payload: the list of fixable config problems. */
  errors?: { errors?: string[] }
}

export interface ThemeSaveInput {
  id: string | null
  name: string
  description: string
  theme_config?: StorefrontConfig
  thumbnail_url?: string | null
  status?: ThemeStatus
}

export interface PublishedTheme {
  id: string
  name: string
  description: string
  thumbnail_url: string | null
  theme_config: StorefrontConfig
  used_by: number
  created_at: string
}

export interface ApplyThemeResult {
  ok: boolean
  applied_theme_id?: string
  theme_name?: string
  accent?: string
  error?: string
}