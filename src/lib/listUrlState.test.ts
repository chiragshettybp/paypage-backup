import { describe, expect, it } from 'vitest'
import {
  isValidDateString,
  parseListUrl,
  serializeListUrl,
  setListDateRange,
  setListFilter,
  setListPage,
  setListSearch,
  type ListUrlOptions,
} from './listUrlState'

const options: ListUrlOptions = {
  filters: [
    { key: 'status', values: ['pending', 'approved', 'rejected', 'completed'] },
    { key: 'type', values: ['order', 'booking'] },
  ],
}

function params(qs: string): URLSearchParams {
  return new URLSearchParams(qs)
}

describe('isValidDateString', () => {
  it('accepts real calendar dates', () => {
    expect(isValidDateString('2026-09-21')).toBe(true)
    expect(isValidDateString('2024-02-29')).toBe(true)
  })

  it('rejects malformed and impossible dates', () => {
    expect(isValidDateString('2026-13-01')).toBe(false)
    expect(isValidDateString('2026-00-10')).toBe(false)
    expect(isValidDateString('2026-09-32')).toBe(false)
    expect(isValidDateString('2026-09-1')).toBe(false)
    expect(isValidDateString('2026/09/21')).toBe(false)
    expect(isValidDateString('not-a-date')).toBe(false)
  })
})

describe('parseListUrl', () => {
  it('returns defaults for an empty query string', () => {
    const state = parseListUrl(params(''), options)
    expect(state).toEqual({ page: 0, filters: {} })
  })

  it('parses search, page and whitelisted filters', () => {
    const state = parseListUrl(params('q=ravi&status=pending&type=order&page=3&from=2026-09-01&to=2026-09-30'), options)
    expect(state).toEqual({
      q: 'ravi',
      from: '2026-09-01',
      to: '2026-09-30',
      page: 3,
      filters: { status: 'pending', type: 'order' },
    })
  })

  it('trims whitespace on q and filter values', () => {
    const state = parseListUrl(params('q=%20%20ravi%20&status=pending%20'), options)
    expect(state.q).toBe('ravi')
    expect(state.filters.status).toBe('pending')
  })

  it('drops unknown filter values instead of erroring', () => {
    const state = parseListUrl(params('status=unknown&type=order&q='), options)
    expect(state.filters).toEqual({ type: 'order' })
    expect(state.q).toBeUndefined()
  })

  it('drops filters that are not in the spec at all', () => {
    const state = parseListUrl(params('role=admin&status=pending'), options)
    expect(state.filters).toEqual({ status: 'pending' })
  })

  it('drops malformed date values', () => {
    const state = parseListUrl(params('from=bad&to=2026-13-40&status=pending'), options)
    expect(state.from).toBeUndefined()
    expect(state.to).toBeUndefined()
  })

  it('normalizes a reversed date range so from never exceeds to', () => {
    const state = parseListUrl(params('from=2026-09-30&to=2026-09-10'), options)
    expect(state.from).toBe('2026-09-10')
    expect(state.to).toBe('2026-09-30')
  })

  it('coerces page to a non-negative integer', () => {
    expect(parseListUrl(params('page=-1'), options).page).toBe(0)
    expect(parseListUrl(params('page=abc'), options).page).toBe(0)
    expect(parseListUrl(params('page=2.5'), options).page).toBe(0)
    expect(parseListUrl(params('page=7'), options).page).toBe(7)
  })
})

describe('serializeListUrl', () => {
  it('omits defaults and empty filters', () => {
    expect(serializeListUrl({ page: 0, filters: {} }).toString()).toBe('')
  })

  it('serializes every non-default value', () => {
    const qs = serializeListUrl({
      q: 'ravi',
      from: '2026-09-01',
      to: '2026-09-30',
      page: 2,
      filters: { status: 'pending', type: 'order' },
    }).toString()
    expect(qs).toContain('q=ravi')
    expect(qs).toContain('status=pending')
    expect(qs).toContain('type=order')
    expect(qs).toContain('from=2026-09-01')
    expect(qs).toContain('to=2026-09-30')
    expect(qs).toContain('page=2')
  })
})

describe('round-trip parse(serialize(state)) === state', () => {
  it('preserves a fully populated state', () => {
    const state = {
      q: 'ravi',
      from: '2026-09-01',
      to: '2026-09-30',
      page: 2,
      filters: { status: 'pending', type: 'order' },
    }
    expect(parseListUrl(serializeListUrl(state), options)).toEqual(state)
  })

  it('preserves an empty state', () => {
    const state = { page: 0, filters: {} }
    expect(parseListUrl(serializeListUrl(state), options)).toEqual(state)
  })

  it('preserves a q-only state', () => {
    const state = { q: 'hello world', page: 0, filters: {} }
    expect(parseListUrl(serializeListUrl(state), options)).toEqual(state)
  })
})

describe('page resets to 0 on any filter change', () => {
  it('setListFilter resets the page', () => {
    const prev = { q: 'ravi', page: 4, filters: { status: 'approved' } }
    expect(setListFilter(prev, 'status', 'pending').page).toBe(0)
    expect(setListSearch(prev, 'new').page).toBe(0)
    expect(setListDateRange(prev, '2026-09-01', '2026-09-30').page).toBe(0)
  })

  it('setListFilter drops a filter when cleared', () => {
    const prev = { q: 'ravi', page: 4, filters: { status: 'approved', type: 'order' } }
    expect(setListFilter(prev, 'status', '').filters).toEqual({ type: 'order' })
  })

  it('setListPage clamps below zero', () => {
    expect(setListPage({ page: 3, filters: {} }, -5).page).toBe(0)
    expect(setListPage({ page: 3, filters: {} }, 2).page).toBe(2)
  })
})