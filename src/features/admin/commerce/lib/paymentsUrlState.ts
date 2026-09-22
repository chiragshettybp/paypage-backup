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
import { ordersRangeToIso } from './ordersUrlState'

/**
 * URL-state contract for the Payments ledger (/admin?view=payments):
 * q = payment id / razorpay order/payment id / reference id / seller,
 * status ∈ {created, pending, authorized, captured, failed, refunded},
 * type ∈ {order, booking}, from/to = yyyy-mm-dd day bounds.
 */
export interface PaymentsListUrlState extends ListUrlState {
  type: string
}

const OPTIONS: ListUrlOptions = {
  filters: [
    {
      key: 'status',
      values: ['created', 'pending', 'authorized', 'captured', 'failed', 'refunded'],
    },
    { key: 'type', values: ['order', 'booking'] },
  ],
}

export function parsePaymentsListUrl(searchParams: URLSearchParams): PaymentsListUrlState {
  const base = parseListUrl(searchParams, OPTIONS)
  return { ...base, type: base.filters.type ?? '' }
}

export function serializePaymentsListUrl(state: PaymentsListUrlState): URLSearchParams {
  return serializeListUrl(state)
}

export function setPaymentsSearch(prev: PaymentsListUrlState, q: string): PaymentsListUrlState {
  return { ...setListSearch(prev, q), type: prev.type }
}

export function setPaymentsStatus(prev: PaymentsListUrlState, status: string): PaymentsListUrlState {
  return { ...setListFilter(prev, 'status', status), type: prev.type }
}

export function setPaymentsType(prev: PaymentsListUrlState, type: string): PaymentsListUrlState {
  return { ...setListFilter(prev, 'type', type), type: prev.type }
}

export function setPaymentsDateRange(prev: PaymentsListUrlState, from?: string, to?: string): PaymentsListUrlState {
  return { ...setListDateRange(prev, from, to), type: prev.type }
}

export function setPaymentsPage(prev: PaymentsListUrlState, page: number): PaymentsListUrlState {
  return { ...setListPage(prev, page), type: prev.type }
}

/**
 * Convert the UI's yyyy-mm-dd day bounds into an ISO timestamptz window for
 * the RPC (from starts the day, to covers through the end of the day).
 */
export function paymentsRangeToIso(from?: string, to?: string): { from: string | null; to: string | null } {
  return ordersRangeToIso(from, to)
}

export { isValidDateString }