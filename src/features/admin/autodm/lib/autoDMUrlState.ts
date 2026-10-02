import {
  isValidDateString,
  parseListUrl,
  serializeListUrl,
  setListDateRange,
  setListFilter,
  setListPage,
  setListSearch,
  type ListUrlOptions,
  type ListUrlState,
} from '../../../../lib/listUrlState'
import { ordersRangeToIso } from '../../commerce/lib/ordersUrlState'

/**
 * URL-state contract for the AutoDM review queue (/admin/autodm and
 * /admin?view=autodm): q = Instagram handle / creator name / username / email,
 * status ∈ {pending, approved, rejected} (empty = all),
 * from/to = yyyy-mm-dd day bounds.
 */
export type AutoDMListUrlState = ListUrlState

const OPTIONS: ListUrlOptions = {
  filters: [{ key: 'status', values: ['pending', 'approved', 'rejected'] }],
}

export function parseAutoDMListUrl(searchParams: URLSearchParams): AutoDMListUrlState {
  return parseListUrl(searchParams, OPTIONS)
}

export function serializeAutoDMListUrl(state: AutoDMListUrlState): URLSearchParams {
  return serializeListUrl(state)
}

export function setAutoDMSearch(prev: AutoDMListUrlState, q: string): AutoDMListUrlState {
  return setListSearch(prev, q)
}

export function setAutoDMStatus(prev: AutoDMListUrlState, status: string): AutoDMListUrlState {
  return setListFilter(prev, 'status', status)
}

export function setAutoDMDateRange(
  prev: AutoDMListUrlState,
  from?: string,
  to?: string,
): AutoDMListUrlState {
  return setListDateRange(prev, from, to)
}

export function setAutoDMPage(prev: AutoDMListUrlState, page: number): AutoDMListUrlState {
  return setListPage(prev, page)
}

/** yyyy-mm-dd day bounds -> ISO timestamptz window (to covers the whole day). */
export function autoDMRangeToIso(from?: string, to?: string): { from: string | null; to: string | null } {
  return ordersRangeToIso(from, to)
}

export { isValidDateString }