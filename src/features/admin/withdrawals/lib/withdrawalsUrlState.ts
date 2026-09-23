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
 * URL-state contract for the Withdrawals queue (/admin?view=withdrawals):
 * q = withdrawal id / creator name / username / email / Manual reference,
 * status ∈ {pending, approved, rejected, completed} (empty = all),
 * from/to = yyyy-mm-dd day bounds.
 */
export type WithdrawalsListUrlState = ListUrlState

const OPTIONS: ListUrlOptions = {
  filters: [
    { key: 'status', values: ['pending', 'approved', 'rejected', 'completed'] },
  ],
}

export function parseWithdrawalsListUrl(searchParams: URLSearchParams): WithdrawalsListUrlState {
  return parseListUrl(searchParams, OPTIONS)
}

export function serializeWithdrawalsListUrl(state: WithdrawalsListUrlState): URLSearchParams {
  return serializeListUrl(state)
}

export function setWithdrawalsSearch(prev: WithdrawalsListUrlState, q: string): WithdrawalsListUrlState {
  return setListSearch(prev, q)
}

export function setWithdrawalsStatus(prev: WithdrawalsListUrlState, status: string): WithdrawalsListUrlState {
  return setListFilter(prev, 'status', status)
}

export function setWithdrawalsDateRange(
  prev: WithdrawalsListUrlState,
  from?: string,
  to?: string,
): WithdrawalsListUrlState {
  return setListDateRange(prev, from, to)
}

export function setWithdrawalsPage(prev: WithdrawalsListUrlState, page: number): WithdrawalsListUrlState {
  return setListPage(prev, page)
}

/**
 * Convert the UI's yyyy-mm-dd day bounds into an ISO timestamptz window for
 * the RPC (from starts the day, to covers through the end of the day).
 */
export function withdrawalsRangeToIso(from?: string, to?: string): { from: string | null; to: string | null } {
  return ordersRangeToIso(from, to)
}

export { isValidDateString }