import { describe, expect, it } from 'vitest'
import {
  parseBalancesListUrl,
  serializeBalancesListUrl,
  setBalancesPage,
  setBalancesSearch,
  setBalancesSort,
} from './balancesUrlState'

function params(qs: string): URLSearchParams {
  return new URLSearchParams(qs)
}

describe('balances sheet URL state', () => {
  it('defaults to balance sort for an empty query string', () => {
    expect(parseBalancesListUrl(params(''))).toEqual({
      q: undefined,
      page: 0,
      filters: {},
      sort: 'balance',
    })
  })

  it('parses q, sort and page', () => {
    const state = parseBalancesListUrl(params('q=chirag&sort=pending&page=2'))
    expect(state).toEqual({ q: 'chirag', page: 2, filters: {}, sort: 'pending' })
  })

  it('accepts the whitelisted sort keys', () => {
    for (const sort of ['balance', 'pending', 'name']) {
      expect(parseBalancesListUrl(params(`sort=${sort}`)).sort).toBe(sort)
    }
  })

  it('falls back to balance sort for unknown keys', () => {
    expect(parseBalancesListUrl(params('sort=age')).sort).toBe('balance')
    expect(parseBalancesListUrl(params('sort=')).sort).toBe('balance')
  })

  it('round-trips parse(serialize(state)) === state', () => {
    const state = { q: 'alex', page: 1, filters: {}, sort: 'name' } as const
    expect(parseBalancesListUrl(serializeBalancesListUrl(state))).toEqual(state)
  })

  it('drops the sort param when it equals the default', () => {
    const paramsOut = serializeBalancesListUrl({ q: '', page: 0, filters: {}, sort: 'balance' })
    expect(paramsOut.toString()).toBe('')
    expect(serializeBalancesListUrl({ q: '', page: 0, filters: {}, sort: 'pending' }).toString()).toBe('sort=pending')
  })

  it('resets the page when search or sort changes', () => {
    const prev = { q: 'a', page: 4, filters: {}, sort: 'balance' }
    expect(setBalancesSearch(prev, 'b')).toEqual({ q: 'b', page: 0, filters: {}, sort: 'balance' })
    expect(setBalancesSort(prev, 'pending')).toEqual({ q: 'a', page: 0, filters: {}, sort: 'pending' })
    expect(setBalancesPage(prev, 1)).toEqual({ q: 'a', page: 1, filters: {}, sort: 'balance' })
  })

  it('returns the same state object for an unchanged sort', () => {
    const prev = { q: 'a', page: 2, filters: {}, sort: 'pending' }
    expect(setBalancesSort(prev, 'pending')).toBe(prev)
    expect(setBalancesSort(prev, ' name ')).not.toBe(prev)
  })
})