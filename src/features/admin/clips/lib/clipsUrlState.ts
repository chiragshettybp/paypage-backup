import {
  parseListUrl,
  serializeListUrl,
  setListFilter,
  setListPage,
  setListSearch,
  type ListUrlOptions,
  type ListUrlState,
} from '../../../../lib/listUrlState'

/**
 * URL-state contract for Clipping campaigns (`/admin?view=clips`).
 *
 * List-only by design: there are no sub-sections, tabs or drawers here. The
 * page carries only its own list state:
 *
 *   q      search (title)
 *   status ? {draft, published, paused, closed}
 *   page   0-based
 *   sort   `<column>:<asc|desc>` over the campaign list columns
 *
 * Everything else lives on detail routes:
 * - `/admin/clips/campaigns/new` is the only create entry point
 * - `/admin/clips/campaigns/:id` owns lifecycle, budget, edit form,
 *   participants and its campaign-scoped clip queue (local state, not URL)
 * - `/admin/clips/submissions/:id` owns the review workspace
 *
 * Unknown params (including the retired `surface` / `screen` / `tab` /
 * queue params from the drawer era) are ignored rather than trusted, so an
 * old bookmarked drawer link still lands on the list instead of an RPC.
 */
export { CLIP_SORT_KEYS } from '../../lib/types'
import { CLIP_SORT_KEYS, type ClipSortDir, type ClipSortKey } from '../../lib/types'

export type { ClipSortDir, ClipSortKey } from '../../lib/types'

export type ClipsUrlState = ListUrlState & {
  sortKey: ClipSortKey
  sortDir: ClipSortDir
}

const OPTIONS: ListUrlOptions = {
  filters: [{ key: 'status', values: ['draft', 'published', 'paused', 'closed'] }],
}

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function parseClipsUrl(searchParams: URLSearchParams): ClipsUrlState {
  const base = parseListUrl(searchParams, OPTIONS)

  const [rawSort, rawDir] = (searchParams.get('sort')?.trim() ?? '').split(':')
  const sortKey = (CLIP_SORT_KEYS as readonly string[]).includes(rawSort)
    ? (rawSort as ClipSortKey)
    : 'title'
  const sortDir: ClipSortDir = rawDir === 'desc' ? 'desc' : 'asc'

  return {
    ...base,
    sortKey,
    sortDir,
  }
}

export function serializeClipsUrl(state: ClipsUrlState): URLSearchParams {
  const params = serializeListUrl(state)
  params.set('view', 'clips')
  params.set('sort', `${state.sortKey}:${state.sortDir}`)
  return params
}

export function setClipSearch(prev: ClipsUrlState, q: string): ClipsUrlState {
  return { ...setListSearch(prev, q), sortKey: prev.sortKey, sortDir: prev.sortDir }
}

export function setClipStatus(prev: ClipsUrlState, status: string): ClipsUrlState {
  return { ...setListFilter(prev, 'status', status), sortKey: prev.sortKey, sortDir: prev.sortDir }
}

export function setClipPage(prev: ClipsUrlState, page: number): ClipsUrlState {
  return { ...setListPage(prev, page), sortKey: prev.sortKey, sortDir: prev.sortDir }
}

/**
 * Change the sort. Clicking the active column flips direction, which is the
 * affordance DataTable's header button implies. Any sort change resets to page
 * 0, so the admin never lands on an empty page 4.
 */
export function setClipSort(prev: ClipsUrlState, key: string): ClipsUrlState {
  const next = (CLIP_SORT_KEYS as readonly string[]).includes(key) ? (key as ClipSortKey) : prev.sortKey
  const sortDir: ClipSortDir = next === prev.sortKey && prev.sortDir === 'asc' ? 'desc' : 'asc'
  return { ...prev, page: 0, sortKey: next, sortDir }
}

/** The full-page admin route for one campaign. Rows link here. */
export function clipCampaignPageHref(id: string): string {
  return `/admin/clips/campaigns/${id}`
}

/** The full-page admin route for one submission's review workspace. */
export function clipSubmissionPageHref(id: string): string {
  return `/admin/clips/submissions/${id}`
}

/**
 * Back-compat aliases. The campaign table and any external link still import
 * these names; they now resolve to the detail routes (there is no drawer).
 */
export function clipCampaignHref(id: string): string {
  return clipCampaignPageHref(id)
}

/** Back-compat alias: the review queue row links to the submission page. */
export function clipReviewHref(id: string): string {
  return clipSubmissionPageHref(id)
}
