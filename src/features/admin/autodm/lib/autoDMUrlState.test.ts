import { describe, expect, it } from 'vitest'
import {
  autoDMRangeToIso,
  parseAutoDMListUrl,
  serializeAutoDMListUrl,
  setAutoDMDateRange,
  setAutoDMPage,
  setAutoDMSearch,
  setAutoDMStatus,
} from './autoDMUrlState'

function params(qs: string): URLSearchParams {
  return new URLSearchParams(qs)
}

describe('AutoDM queue URL state', () => {
  it('parses defaults for an empty query string', () => {
    expect(parseAutoDMListUrl(params(''))).toEqual({ page: 0, filters: {} })
  })

  it('parses search, status, date range and page', () => {
    const state = parseAutoDMListUrl(
      params('q=bo&status=pending&from=2026-09-01&to=2026-09-24&page=3'),
    )
    expect(state.q).toBe('bo')
    expect(state.filters.status).toBe('pending')
    expect(state.from).toBe('2026-09-01')
    expect(state.to).toBe('2026-09-24')
    expect(state.page).toBe(3)
  })

  it('drops a status outside the allow-list rather than trusting the URL', () => {
    expect(parseAutoDMListUrl(params('status=nonsense')).filters.status).toBeUndefined()
  })

  it('resets to page 1 when the queue is narrowed', () => {
    const paged = parseAutoDMListUrl(params('page=4'))
    expect(setAutoDMSearch(paged, 'bo').page).toBe(0)
    expect(setAutoDMStatus(paged, 'rejected').page).toBe(0)
    expect(setAutoDMDateRange(paged, '2026-09-01').page).toBe(0)
  })

  it('clears the filter when the value is blank', () => {
    const filtered = parseAutoDMListUrl(params('status=approved'))
    expect(setAutoDMStatus(filtered, '').filters.status).toBeUndefined()
  })

  it('round-trips through serialisation', () => {
    const state = parseAutoDMListUrl(params('q=bo&status=pending&from=2026-09-01&page=2'))
    expect(parseAutoDMListUrl(serializeAutoDMListUrl(state))).toEqual(state)
  })

  it('keeps the page when only the page changes', () => {
    const state = setAutoDMStatus(parseAutoDMListUrl(params('status=pending')), 'approved')
    expect(setAutoDMPage(state, 7).page).toBe(7)
  })
})

describe('autoDMRangeToIso', () => {
  it('expands day bounds so "to" covers the whole final day', () => {
    const { from, to } = autoDMRangeToIso('2026-09-01', '2026-09-24')
    expect(from).toBe('2026-09-01T00:00:00.000Z')
    expect(to).toBe('2026-09-24T23:59:59.999Z')
  })

  it('passes through nulls when no range is set', () => {
    expect(autoDMRangeToIso()).toEqual({ from: null, to: null })
  })
})