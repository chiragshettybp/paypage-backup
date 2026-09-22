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
 * URL-state contract for the sessions catalogue (/admin?view=sessions):
 * q = search (title / creator), status ∈ {active, inactive, archived},
 * page 0-based. Built directly on the shared listUrlState primitives.
 */
export type SessionsListUrlState = ListUrlState

const OPTIONS: ListUrlOptions = {
  filters: [{ key: 'status', values: ['active', 'inactive', 'archived'] }],
}

export function parseSessionsListUrl(searchParams: URLSearchParams): SessionsListUrlState {
  return parseListUrl(searchParams, OPTIONS)
}

export function serializeSessionsListUrl(state: SessionsListUrlState): URLSearchParams {
  return serializeListUrl(state)
}

export function setSessionsSearch(prev: SessionsListUrlState, q: string): SessionsListUrlState {
  return setListSearch(prev, q)
}

export function setSessionsStatus(prev: SessionsListUrlState, status: string): SessionsListUrlState {
  return setListFilter(prev, 'status', status)
}

export function setSessionsPage(prev: SessionsListUrlState, page: number): SessionsListUrlState {
  return setListPage(prev, page)
}