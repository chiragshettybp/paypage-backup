import { describe, expect, it } from 'vitest'
import {
  parsePaymentsListUrl,
  paymentsRangeToIso,
  serializePaymentsListUrl,
  setPaymentsDateRange,
  setPaymentsPage,
  setPaymentsSearch,
  setPaymentsStatus,
  setPaymentsType,
} from './paymentsUrlState'

function params(qs: string): URLSearchParams {
  return new URLSearchParams(qs)
}

describe('payments ledger URL state', () => {
  it('parses defaults for an empty query string', () => {
    expect(parsePaymentsListUrl(params(''))).toEqual({ q: undefined, page: 0, filters: {}, type: '' })
  })

  it('parses search, status, type and page', () => {
    const state = parsePaymentsListUrl(params('q=pay_123&status=captured&type=order&page=2'))
    expect(state).toEqual({
      q: 'pay_123',
      page: 2,
      filters: { status: 'captured', type: 'order' },
      type: 'order',
    })
  })

  it('drops unknown status and type values so stale links stay safe', () => {
    const state = parsePaymentsListUrl(params('status=charged&type=subscription'))
    expect(state.filters).toEqual({})
    expect(state.type).toBe('')
  })

  it('writes filter values verbatim but drops unknown ones at parse time', () => {
    const prev = { q: 'a', page: 4, filters: { status: 'captured' }, type: 'order' }
    const fromSetter = setPaymentsType(prev, 'nonsense')
    expect(fromSetter.filters.type).toBe('nonsense')
    expect(parsePaymentsListUrl(serializePaymentsListUrl(fromSetter)).type).toBe('')
  })

  it('round-trips parse(serialize(state)) === state', () => {
    const state = {
      q: 'pay_9',
      page: 1,
      filters: { status: 'refunded', type: 'booking' },
      type: 'booking',
    } as const
    expect(parsePaymentsListUrl(serializePaymentsListUrl(state))).toEqual(state)
  })

  it('round-trips an empty state', () => {
    expect(
      parsePaymentsListUrl(serializePaymentsListUrl({ q: '', page: 0, filters: {}, type: '' })),
    ).toEqual({
      q: undefined,
      page: 0,
      filters: {},
      type: '',
    })
  })

  it('resets the page when filters or search change', () => {
    const prev = { q: 'a', page: 4, filters: { status: 'captured' }, type: 'order' }
    expect(setPaymentsSearch(prev, 'b').page).toBe(0)
    expect(setPaymentsStatus(prev, 'failed').page).toBe(0)
    expect(setPaymentsStatus(prev, 'failed').filters.status).toBe('failed')
    expect(setPaymentsType(prev, 'booking').page).toBe(0)
    expect(setPaymentsType(prev, 'booking').filters.type).toBe('booking')
    expect(setPaymentsDateRange(prev, '2026-09-01', '2026-09-30').from).toBe('2026-09-01')
    expect(setPaymentsPage(prev, 1).page).toBe(1)
    expect(setPaymentsPage(prev, 1).type).toBe('order')
  })

  it('converts yyyy-mm-dd bounds to ISO timestamptz edges', () => {
    expect(paymentsRangeToIso('2026-09-10', '2026-09-12')).toEqual({
      from: '2026-09-10T00:00:00.000Z',
      to: '2026-09-12T23:59:59.999Z',
    })
    expect(paymentsRangeToIso(undefined, undefined)).toEqual({ from: null, to: null })
    expect(paymentsRangeToIso('not-a-date', '2026-09-12')).toEqual({
      from: null,
      to: '2026-09-12T23:59:59.999Z',
    })
  })
})