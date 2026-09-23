import { describe, expect, it } from 'vitest'
import {
  parseWithdrawalsListUrl,
  serializeWithdrawalsListUrl,
  setWithdrawalsDateRange,
  setWithdrawalsPage,
  setWithdrawalsSearch,
  setWithdrawalsStatus,
  withdrawalsRangeToIso,
} from './withdrawalsUrlState'

function params(qs: string): URLSearchParams {
  return new URLSearchParams(qs)
}

describe('withdrawals queue URL state', () => {
  it('parses defaults for an empty query string', () => {
    expect(parseWithdrawalsListUrl(params(''))).toEqual({ q: undefined, page: 0, filters: {} })
  })

  it('parses search, status and page', () => {
    const state = parseWithdrawalsListUrl(params('q=phase11wd&status=pending&page=2'))
    expect(state).toEqual({
      q: 'phase11wd',
      page: 2,
      filters: { status: 'pending' },
    })
  })

  it('drops unknown status values so stale links stay safe', () => {
    const state = parseWithdrawalsListUrl(params('status=processing'))
    expect(state.filters).toEqual({})
  })

  it('writes filter values verbatim but drops unknown ones at parse time', () => {
    const prev = { q: 'a', page: 4, filters: { status: 'pending' } }
    const setter = setWithdrawalsStatus(prev, 'nonsense')
    expect(setter.filters.status).toBe('nonsense')
    expect(parseWithdrawalsListUrl(serializeWithdrawalsListUrl(setter)).filters).toEqual({})
  })

  it('round-trips parse(serialize(state)) === state', () => {
    const state = {
      q: 'UTR-WD-1000',
      page: 3,
      filters: { status: 'completed' },
    } as const
    expect(parseWithdrawalsListUrl(serializeWithdrawalsListUrl(state))).toEqual(state)
  })

  it('round-trips an empty state', () => {
    expect(parseWithdrawalsListUrl(serializeWithdrawalsListUrl({ q: '', page: 0, filters: {} }))).toEqual({
      q: undefined,
      page: 0,
      filters: {},
    })
  })

  it('resets the page when filters, search or date range change', () => {
    const prev = { q: 'a', page: 4, filters: { status: 'pending' } }
    expect(setWithdrawalsSearch(prev, 'b').page).toBe(0)
    expect(setWithdrawalsStatus(prev, 'rejected').page).toBe(0)
    expect(setWithdrawalsStatus(prev, 'rejected').filters.status).toBe('rejected')
    expect(setWithdrawalsDateRange(prev, '2026-09-01', '2026-09-30').from).toBe('2026-09-01')
    expect(setWithdrawalsPage(prev, 1).page).toBe(1)
    expect(setWithdrawalsPage(prev, 1).filters.status).toBe('pending')
  })

  it('converts yyyy-mm-dd bounds to ISO timestamptz edges', () => {
    expect(withdrawalsRangeToIso('2026-09-10', '2026-09-12')).toEqual({
      from: '2026-09-10T00:00:00.000Z',
      to: '2026-09-12T23:59:59.999Z',
    })
    expect(withdrawalsRangeToIso(undefined, undefined)).toEqual({ from: null, to: null })
    expect(withdrawalsRangeToIso('not-a-date', '2026-09-12')).toEqual({
      from: null,
      to: '2026-09-12T23:59:59.999Z',
    })
  })
})