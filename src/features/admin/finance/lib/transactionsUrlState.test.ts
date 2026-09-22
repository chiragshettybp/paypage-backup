import { describe, expect, it } from 'vitest'
import {
  parseTransactionsListUrl,
  serializeTransactionsListUrl,
  setTransactionsDateRange,
  setTransactionsPage,
  setTransactionsSearch,
  setTransactionsType,
  transactionsRangeToIso,
} from './transactionsUrlState'

function params(qs: string): URLSearchParams {
  return new URLSearchParams(qs)
}

describe('transactions ledger URL state', () => {
  it('parses defaults for an empty query string', () => {
    expect(parseTransactionsListUrl(params(''))).toEqual({ q: undefined, page: 0, filters: {}, type: '' })
  })

  it('parses search, type and page', () => {
    const state = parseTransactionsListUrl(params('q=UTR-TEST-0002&type=withdrawal&page=1'))
    expect(state).toEqual({
      q: 'UTR-TEST-0002',
      page: 1,
      filters: { type: 'withdrawal' },
      type: 'withdrawal',
    })
  })

  it('accepts every valid ledger type', () => {
    for (const type of ['sale', 'withdrawal', 'withdrawal_reversal', 'adjustment']) {
      expect(parseTransactionsListUrl(params(`type=${type}`)).type).toBe(type)
    }
  })

  it('drops unknown type values so stale links stay safe', () => {
    const state = parseTransactionsListUrl(params('type=chargeback'))
    expect(state.filters).toEqual({})
    expect(state.type).toBe('')
  })

  it('writes filter values verbatim but drops unknown ones at parse time', () => {
    const prev = { q: 'a', page: 4, filters: { type: 'adjustment' }, type: 'adjustment' }
    const setter = setTransactionsType(prev, 'nonsense')
    expect(setter.filters.type).toBe('nonsense')
    expect(parseTransactionsListUrl(serializeTransactionsListUrl(setter)).type).toBe('')
  })

  it('round-trips parse(serialize(state)) === state', () => {
    const state = {
      q: 'pay_9',
      page: 1,
      filters: { type: 'withdrawal_reversal' },
      type: 'withdrawal_reversal',
    } as const
    expect(parseTransactionsListUrl(serializeTransactionsListUrl(state))).toEqual(state)
  })

  it('round-trips an empty state', () => {
    expect(parseTransactionsListUrl(serializeTransactionsListUrl({ q: '', page: 0, filters: {}, type: '' }))).toEqual({
      q: undefined,
      page: 0,
      filters: {},
      type: '',
    })
  })

  it('resets the page when filters, search or date range change', () => {
    const prev = { q: 'a', page: 4, filters: { type: 'sale' }, type: 'sale' }
    expect(setTransactionsSearch(prev, 'b').page).toBe(0)
    expect(setTransactionsType(prev, 'adjustment').page).toBe(0)
    expect(setTransactionsType(prev, 'adjustment').filters.type).toBe('adjustment')
    expect(setTransactionsDateRange(prev, '2026-09-01', '2026-09-30').from).toBe('2026-09-01')
    expect(setTransactionsPage(prev, 1).page).toBe(1)
    expect(setTransactionsPage(prev, 1).type).toBe('sale')
  })

  it('converts yyyy-mm-dd bounds to ISO timestamptz edges', () => {
    expect(transactionsRangeToIso('2026-09-10', '2026-09-12')).toEqual({
      from: '2026-09-10T00:00:00.000Z',
      to: '2026-09-12T23:59:59.999Z',
    })
    expect(transactionsRangeToIso(undefined, undefined)).toEqual({ from: null, to: null })
    expect(transactionsRangeToIso('not-a-date', '2026-09-12')).toEqual({
      from: null,
      to: '2026-09-12T23:59:59.999Z',
    })
  })
})