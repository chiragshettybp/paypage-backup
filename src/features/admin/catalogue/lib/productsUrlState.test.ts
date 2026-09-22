import { describe, expect, it } from 'vitest'
import {
  parseProductsListUrl,
  serializeProductsListUrl,
  setProductsPage,
  setProductsPriceRange,
  setProductsSearch,
  setProductsStatus,
} from './productsUrlState'

function params(qs: string): URLSearchParams {
  return new URLSearchParams(qs)
}

const EMPTY = {
  q: undefined,
  from: undefined,
  to: undefined,
  page: 0,
  filters: {},
  priceMin: null,
  priceMax: null,
}

describe('products catalogue URL state', () => {
  it('parses defaults for an empty query string', () => {
    expect(parseProductsListUrl(params(''))).toEqual(EMPTY)
  })

  it('parses search, status, price bounds and page', () => {
    const state = parseProductsListUrl(params('q=tarot&status=published&priceMin=100&priceMax=500&page=2'))
    expect(state).toEqual({
      q: 'tarot',
      page: 2,
      filters: { status: 'published' },
      priceMin: 100,
      priceMax: 500,
    })
  })

  it('swaps inverted price bounds', () => {
    const state = parseProductsListUrl(params('priceMin=900&priceMax=50'))
    expect(state.priceMin).toBe(50)
    expect(state.priceMax).toBe(900)
  })

  it('drops invalid price values', () => {
    expect(parseProductsListUrl(params('priceMin=abc&priceMax=-5')).priceMin).toBeNull()
    expect(parseProductsListUrl(params('priceMax=-5')).priceMax).toBeNull()
  })

  it('round-trips parse(serialize(state))', () => {
    const state = {
      q: 'moon',
      page: 1,
      filters: { status: 'draft' },
      priceMin: 10,
      priceMax: 600,
    }
    expect(parseProductsListUrl(serializeProductsListUrl(state))).toEqual(state)
  })

  it('serializes only non-null price bounds', () => {
    const paramsOut = serializeProductsListUrl({ ...EMPTY, priceMin: 25 })
    expect(paramsOut.has('priceMax')).toBe(false)
    expect(paramsOut.get('priceMin')).toBe('25')
  })

  it('one-sided price bounds are kept as-is', () => {
    const prev = { ...EMPTY, priceMin: 100 }
    expect(setProductsPriceRange(prev, 200, null)).toEqual({ ...EMPTY, priceMin: 200 })
  })

  it('swaps min/max in a changed range and resets the page', () => {
    const prev = { ...EMPTY, page: 3, priceMin: 10, priceMax: 20 }
    expect(setProductsPriceRange(prev, 300, 50)).toEqual({
      ...EMPTY,
      page: 0,
      priceMin: 50,
      priceMax: 300,
    })
  })

  it('keeps price bounds across search and status changes', () => {
    const prev = { ...EMPTY, filters: { status: 'published' }, priceMin: 10, priceMax: 900 }
    expect(setProductsSearch(prev, 'x').priceMin).toBe(10)
    expect(setProductsStatus(setProductsSearch(prev, 'x'), 'archived').filters).toEqual({
      status: 'archived',
    })
    expect(setProductsStatus(prev, 'archived').priceMax).toBe(900)
  })

  it('resets the page when search, status or price change', () => {
    const prev = { ...EMPTY, page: 4, priceMin: 10 }
    expect(setProductsSearch(prev, 'a').page).toBe(0)
    expect(setProductsStatus(prev, 'draft').page).toBe(0)
    expect(setProductsPriceRange(prev, 20, null).page).toBe(0)
    expect(setProductsPage(prev, 2).page).toBe(2)
  })
})