import { describe, expect, it } from 'vitest'
import {
  ordersRangeToIso,
  parseOrdersListUrl,
  serializeOrdersListUrl,
  setOrdersCreator,
  setOrdersDateRange,
  setOrdersPage,
  setOrdersPayment,
  setOrdersSearch,
  setOrdersStatus,
} from './ordersUrlState'

function params(qs: string): URLSearchParams {
  return new URLSearchParams(qs)
}

describe('orders ledger URL state', () => {
  it('parses defaults for an empty query string', () => {
    expect(parseOrdersListUrl(params(''))).toEqual({ q: undefined, page: 0, filters: {}, payment: '', creator: '' })
  })

  it('parses search, status, payment, creator and page', () => {
    const state = parseOrdersListUrl(params('q=ord_123&status=paid&payment=captured&creator=priya&page=2'))
    expect(state).toEqual({
      q: 'ord_123',
      page: 2,
      filters: { status: 'paid' },
      payment: 'captured',
      creator: 'priya',
    })
  })

  it('drops unknown status and payment values so stale links stay safe', () => {
    const state = parseOrdersListUrl(params('status=not-a-status&payment=charged&creator=priya'))
    expect(state.filters).toEqual({})
    expect(state.payment).toBe('')
    expect(state.creator).toBe('priya')
  })

  it('round-trips parse(serialize(state)) === state', () => {
    const state = {
      q: 'ord_9',
      page: 1,
      filters: { status: 'refunded' },
      payment: 'refunded',
      creator: 'sana',
    } as const
    expect(parseOrdersListUrl(serializeOrdersListUrl(state))).toEqual(state)
  })

  it('round-trips an empty state', () => {
    expect(parseOrdersListUrl(serializeOrdersListUrl({ q: '', page: 0, filters: {}, payment: '', creator: '' }))).toEqual({
      q: undefined,
      page: 0,
      filters: {},
      payment: '',
      creator: '',
    })
  })

  it('resets the page when filters or search change, keeps creator context', () => {
    const prev = { q: 'a', page: 4, filters: { status: 'paid' }, payment: 'captured', creator: 'priya' }
    expect(setOrdersSearch(prev, 'b').page).toBe(0)
    expect(setOrdersStatus(prev, 'failed').page).toBe(0)
    expect(setOrdersStatus(prev, 'failed').filters.status).toBe('failed')
    expect(setOrdersPayment(prev, 'refunded').page).toBe(0)
    expect(setOrdersPayment(prev, 'refunded').payment).toBe('refunded')
    expect(setOrdersPayment(prev, 'nonsense').payment).toBe('')
    expect(setOrdersCreator(prev, 'kuan').page).toBe(0)
    expect(setOrdersCreator(prev, 'kuan').creator).toBe('kuan')
    expect(setOrdersDateRange(prev, '2026-09-01', '2026-09-30').from).toBe('2026-09-01')
    expect(setOrdersPage(prev, 1).page).toBe(1)
    expect(setOrdersPage(prev, 1).creator).toBe('priya')
  })

  it('converts yyyy-mm-dd bounds to ISO timestamptz edges', () => {
    expect(ordersRangeToIso('2026-09-10', '2026-09-12')).toEqual({
      from: '2026-09-10T00:00:00.000Z',
      to: '2026-09-12T23:59:59.999Z',
    })
    expect(ordersRangeToIso(undefined, undefined)).toEqual({ from: null, to: null })
    expect(ordersRangeToIso('not-a-date', '2026-09-12')).toEqual({ from: null, to: '2026-09-12T23:59:59.999Z' })
  })
})