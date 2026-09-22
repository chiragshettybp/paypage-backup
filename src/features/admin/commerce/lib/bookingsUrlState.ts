import { ordersRangeToIso } from './ordersUrlState'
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
 * URL-state contract for the Bookings ledger (/admin?view=bookings):
 * q = booking id / session / buyer / seller, status ∈ {pending, confirmed,
 * completed, cancelled, failed}, scope ∈ {upcoming, past}, slot = slot flag ∈
 * {slot_unavailable, normal}, creator = seller, from/to = yyyy-mm-dd bounds.
 */
export interface BookingsListUrlState extends ListUrlState {
  scope: string
  slot: string
  creator: string
}

const OPTIONS: ListUrlOptions = {
  filters: [
    { key: 'status', values: ['pending', 'confirmed', 'completed', 'cancelled', 'failed'] },
    { key: 'scope', values: ['upcoming', 'past'] },
    { key: 'slot', values: ['slot_unavailable', 'normal'] },
  ],
}

function readScalar(searchParams: URLSearchParams, key: string): string {
  return searchParams.get(key)?.trim() ?? ''
}

export function parseBookingsListUrl(searchParams: URLSearchParams): BookingsListUrlState {
  const base = parseListUrl(searchParams, OPTIONS)
  const creator = readScalar(searchParams, 'creator')
  return { ...base, scope: base.filters.scope ?? '', slot: base.filters.slot ?? '', creator }
}

export function serializeBookingsListUrl(state: BookingsListUrlState): URLSearchParams {
  const params = serializeListUrl(state)
  if (state.creator) params.set('creator', state.creator)
  return params
}

export function setBookingsSearch(prev: BookingsListUrlState, q: string): BookingsListUrlState {
  return { ...setListSearch(prev, q), scope: prev.scope, slot: prev.slot, creator: prev.creator }
}

export function setBookingsStatus(prev: BookingsListUrlState, status: string): BookingsListUrlState {
  return { ...setListFilter(prev, 'status', status), scope: prev.scope, slot: prev.slot, creator: prev.creator }
}

export function setBookingsScope(prev: BookingsListUrlState, scope: string): BookingsListUrlState {
  return { ...setListFilter(prev, 'scope', scope), scope: FilterOrEmpty(scope, ['upcoming', 'past']), slot: prev.slot, creator: prev.creator }
}

export function setBookingsSlot(prev: BookingsListUrlState, slot: string): BookingsListUrlState {
  return { ...setListFilter(prev, 'slot', slot), scope: prev.scope, slot: FilterOrEmpty(slot, ['slot_unavailable', 'normal']), creator: prev.creator }
}

export function setBookingsCreator(prev: BookingsListUrlState, creator: string): BookingsListUrlState {
  return { ...prev, page: 0, creator: creator.trim() }
}

export function setBookingsDateRange(prev: BookingsListUrlState, from?: string, to?: string): BookingsListUrlState {
  return { ...setListDateRange(prev, from, to), scope: prev.scope, slot: prev.slot, creator: prev.creator }
}

export function setBookingsPage(prev: BookingsListUrlState, page: number): BookingsListUrlState {
  return { ...setListPage(prev, page), scope: prev.scope, slot: prev.slot, creator: prev.creator }
}

function FilterOrEmpty(value: string, allowed: string[]): string {
  return allowed.includes(value) ? value : ''
}

export function bookingsRangeToIso(from?: string, to?: string): { from: string | null; to: string | null } {
  return ordersRangeToIso(from, to)
}

export { isValidDateString }