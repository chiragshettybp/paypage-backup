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

/**
 * URL-state contract for the Orders ledger (/admin?view=orders):
 * q = order id / item / buyer / seller, status ∈ {pending, paid, failed,
 * refunded}, payment ∈ {created, pending, authorized, captured, failed,
 * refunded}, creator = seller username/name, from/to = yyyy-mm-dd day bounds.
 */
export interface OrdersListUrlState extends ListUrlState {
  payment: string
  creator: string
}

const OPTIONS: ListUrlOptions = {
  filters: [{ key: 'status', values: ['pending', 'paid', 'failed', 'refunded'] }],
}

const PAYMENT_FILTERS = ['created', 'pending', 'authorized', 'captured', 'failed', 'refunded']

function readScalar(searchParams: URLSearchParams, key: string): string {
  return searchParams.get(key)?.trim() ?? ''
}

export function parseOrdersListUrl(searchParams: URLSearchParams): OrdersListUrlState {
  const base = parseListUrl(searchParams, OPTIONS)
  const payment = PAYMENT_FILTERS.includes(readScalar(searchParams, 'payment'))
    ? readScalar(searchParams, 'payment')
    : ''
  const creator = readScalar(searchParams, 'creator')
  return { ...base, payment, creator }
}

export function serializeOrdersListUrl(state: OrdersListUrlState): URLSearchParams {
  const params = serializeListUrl(state)
  if (state.payment) params.set('payment', state.payment)
  if (state.creator) params.set('creator', state.creator)
  return params
}

export function setOrdersSearch(prev: OrdersListUrlState, q: string): OrdersListUrlState {
  return { ...setListSearch(prev, q), payment: prev.payment, creator: prev.creator }
}

export function setOrdersStatus(prev: OrdersListUrlState, status: string): OrdersListUrlState {
  return { ...setListFilter(prev, 'status', status), payment: prev.payment, creator: prev.creator }
}

export function setOrdersPayment(prev: OrdersListUrlState, payment: string): OrdersListUrlState {
  return { ...prev, page: 0, payment: PaymentFilterOrDefault(payment) }
}

export function setOrdersCreator(prev: OrdersListUrlState, creator: string): OrdersListUrlState {
  return { ...prev, page: 0, creator: creator.trim() }
}

export function setOrdersDateRange(prev: OrdersListUrlState, from?: string, to?: string): OrdersListUrlState {
  return { ...setListDateRange(prev, from, to), payment: prev.payment, creator: prev.creator }
}

export function setOrdersPage(prev: OrdersListUrlState, page: number): OrdersListUrlState {
  return { ...setListPage(prev, page), payment: prev.payment, creator: prev.creator }
}

function PaymentFilterOrDefault(value: string): string {
  return PAYMENT_FILTERS.includes(value) ? value : ''
}

/**
 * Convert the UI's yyyy-mm-dd day bounds into an ISO timestamptz window for the
 * RPC (matching the Overview's period conversion): from starts the day,
 * to covers through the end of the day.
 */
export function ordersRangeToIso(from?: string, to?: string): { from: string | null; to: string | null } {
  return {
    from: from && isValidDateString(from) ? `${from}T00:00:00.000Z` : null,
    to: to && isValidDateString(to) ? `${to}T23:59:59.999Z` : null,
  }
}