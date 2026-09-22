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
 * URL-state contract for the Theme Library (/admin?view=themes):
 * q = search (name), status ∈ {draft, published, archived}, page 0-based.
 */
export type ThemesListUrlState = ListUrlState

const OPTIONS: ListUrlOptions = {
  filters: [{ key: 'status', values: ['draft', 'published', 'archived'] }],
}

export function parseThemesListUrl(searchParams: URLSearchParams): ThemesListUrlState {
  return parseListUrl(searchParams, OPTIONS)
}

export function serializeThemesListUrl(state: ThemesListUrlState): URLSearchParams {
  const params = serializeListUrl(state)
  params.set('view', 'themes')
  return params
}

export function setThemeSearch(prev: ThemesListUrlState, q: string): ThemesListUrlState {
  return setListSearch(prev, q)
}

export function setThemeStatus(prev: ThemesListUrlState, status: string): ThemesListUrlState {
  return setListFilter(prev, 'status', status)
}

export function setThemePage(prev: ThemesListUrlState, page: number): ThemesListUrlState {
  return setListPage(prev, page)
}