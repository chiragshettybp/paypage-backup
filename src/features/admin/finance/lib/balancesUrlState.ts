import {
  parseListUrl,
  serializeListUrl,
  setListPage,
  setListSearch,
  type ListUrlOptions,
  type ListUrlState,
} from '../../../../lib/listUrlState'

/**
 * URL-state contract for the Balances sheet (/admin?view=balances):
 * q = creator username / name / email / id, sort ∈ {balance, pending, name}.
 */
export interface BalancesListUrlState extends ListUrlState {
  sort: string
}

const OPTIONS: ListUrlOptions = { filters: [] }

const SORT_VALUES = ['balance', 'pending', 'name']

function readSort(value: string | null): string {
  return value && SORT_VALUES.includes(value) ? value : 'balance'
}

export function parseBalancesListUrl(searchParams: URLSearchParams): BalancesListUrlState {
  const base = parseListUrl(searchParams, OPTIONS)
  return { ...base, sort: readSort(searchParams.get('sort')) }
}

export function serializeBalancesListUrl(state: BalancesListUrlState): URLSearchParams {
  const params = serializeListUrl(state)
  if (state.sort && state.sort !== 'balance') params.set('sort', state.sort)
  return params
}

export function setBalancesSearch(prev: BalancesListUrlState, q: string): BalancesListUrlState {
  return { ...setListSearch(prev, q), sort: prev.sort }
}

export function setBalancesSort(prev: BalancesListUrlState, sort: string): BalancesListUrlState {
  const next = readSort(sort.trim())
  if (next === prev.sort) return prev
  return { ...prev, page: 0, sort: next }
}

export function setBalancesPage(prev: BalancesListUrlState, page: number): BalancesListUrlState {
  return { ...setListPage(prev, page), sort: prev.sort }
}