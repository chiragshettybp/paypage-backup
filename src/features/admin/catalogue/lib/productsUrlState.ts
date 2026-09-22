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
 * URL-state contract for the products catalogue (/admin?view=products):
 * q = search (title / creator), status ∈ {draft, published, archived},
 * priceMin / priceMax = open numeric bounds (parsed + defended), page 0-based.
 * `from`/`to` are reserved by listUrlState for date-range params, so the price
 * bounds live in dedicated query params handled by this module.
 */
export interface ProductsListUrlState extends ListUrlState {
  priceMin: number | null
  priceMax: number | null
}

const OPTIONS: ListUrlOptions = {
  filters: [{ key: 'status', values: ['draft', 'published', 'archived'] }],
}

function parsePrice(raw: string | null): number | null {
  if (raw === null || raw === '') return null
  const value = Number(raw)
  if (!Number.isFinite(value) || value < 0) return null
  return Math.round(value * 100) / 100
}

export function parseProductsListUrl(searchParams: URLSearchParams): ProductsListUrlState {
  const base = parseListUrl(searchParams, OPTIONS)
  let priceMin = parsePrice(searchParams.get('priceMin'))
  let priceMax = parsePrice(searchParams.get('priceMax'))
  if (priceMin !== null && priceMax !== null && priceMin > priceMax) {
    ;[priceMax, priceMin] = [priceMin, priceMax]
  }
  return { ...base, priceMin, priceMax }
}

export function serializeProductsListUrl(state: ProductsListUrlState): URLSearchParams {
  const params = serializeListUrl(state)
  if (state.priceMin !== null) params.set('priceMin', String(state.priceMin))
  if (state.priceMax !== null) params.set('priceMax', String(state.priceMax))
  return params
}

export function setProductsSearch(prev: ProductsListUrlState, q: string): ProductsListUrlState {
  return { ...setListSearch(prev, q), priceMin: prev.priceMin, priceMax: prev.priceMax }
}

export function setProductsStatus(prev: ProductsListUrlState, status: string): ProductsListUrlState {
  return { ...setListFilter(prev, 'status', status), priceMin: prev.priceMin, priceMax: prev.priceMax }
}

export function setProductsPriceRange(
  prev: ProductsListUrlState,
  priceMin: number | null,
  priceMax: number | null,
): ProductsListUrlState {
  const lo = priceMin ?? null
  const hi = priceMax ?? null
  return {
    ...prev,
    page: 0,
    priceMin: lo !== null && hi !== null && lo > hi ? hi : lo,
    priceMax: lo !== null && hi !== null && lo > hi ? lo : hi,
  }
}

export function setProductsPage(prev: ProductsListUrlState, page: number): ProductsListUrlState {
  return { ...setListPage(prev, page), priceMin: prev.priceMin, priceMax: prev.priceMax }
}