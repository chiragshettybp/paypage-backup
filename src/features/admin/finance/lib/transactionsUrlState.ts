import {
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
 * URL-state contract for the Transactions & Ledger feed (/admin?view=transactions):
 * q = entry id / reference id / creator identity / manual UTR,
 * type ∈ {sale, withdrawal, withdrawal_reversal, adjustment, clip_reward},
 * from/to = yyyy-mm-dd day bounds.
 */
export interface TransactionsListUrlState extends ListUrlState {
  type: string
}

const OPTIONS: ListUrlOptions = {
  filters: [{ key: 'type', values: ['sale', 'withdrawal', 'withdrawal_reversal', 'adjustment', 'clip_reward'] }],
}

export function parseTransactionsListUrl(searchParams: URLSearchParams): TransactionsListUrlState {
  const base = parseListUrl(searchParams, OPTIONS)
  return { ...base, type: base.filters.type ?? '' }
}

export function serializeTransactionsListUrl(state: TransactionsListUrlState): URLSearchParams {
  return serializeListUrl(state)
}

export function setTransactionsSearch(prev: TransactionsListUrlState, q: string): TransactionsListUrlState {
  return { ...setListSearch(prev, q), type: prev.type }
}

export function setTransactionsType(prev: TransactionsListUrlState, type: string): TransactionsListUrlState {
  return { ...setListFilter(prev, 'type', type), type: prev.type }
}

export function setTransactionsDateRange(
  prev: TransactionsListUrlState,
  from?: string,
  to?: string,
): TransactionsListUrlState {
  return { ...setListDateRange(prev, from, to), type: prev.type }
}

export function setTransactionsPage(prev: TransactionsListUrlState, page: number): TransactionsListUrlState {
  return { ...setListPage(prev, page), type: prev.type }
}

/**
 * Convert the UI's yyyy-mm-dd day bounds into an ISO timestamptz window for
 * the RPC (from starts the day, to covers through the end of the day).
 */
export function transactionsRangeToIso(from?: string, to?: string): { from: string | null; to: string | null } {
  return ordersRangeToIso(from, to)
}