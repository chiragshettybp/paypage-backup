import { describe, expect, it } from 'vitest'
import { parseListUrl, serializeListUrl, setListFilter, setListPage, setListSearch, type ListUrlOptions } from '../../../../lib/listUrlState'

/**
 * URL-state contract for the creators directory (/admin?view=creators):
 * q = search (name / username / email), status ∈ {active, suspended},
 * role ∈ {creator, admin}, page = 0-based. Unknown values are dropped so a
 * stale link never crashes the page.
 */
const options: ListUrlOptions = {
  filters: [
    { key: 'status', values: ['active', 'suspended'] },
    { key: 'role', values: ['creator', 'admin'] },
  ],
}

function params(qs: string): URLSearchParams {
  return new URLSearchParams(qs)
}

describe('creators directory URL state', () => {
  it('parses defaults for an empty query string', () => {
    expect(parseListUrl(params(''), options)).toEqual({ page: 0, filters: {} })
  })

  it('parses search, both filters and page', () => {
    const state = parseListUrl(params('q=priya&status=suspended&role=creator&page=2'), options)
    expect(state).toEqual({
      q: 'priya',
      page: 2,
      filters: { status: 'suspended', role: 'creator' },
    })
  })

  it('drops unknown status values so stale links stay safe', () => {
    const state = parseListUrl(params('status=not-a-status&role=admin'), options)
    expect(state.filters).toEqual({ role: 'admin' })
  })

  it('round-trips parse(serialize(state)) === state', () => {
    const state = {
      q: 'skyline',
      page: 3,
      filters: { status: 'active', role: 'creator' },
    }
    expect(parseListUrl(serializeListUrl(state), options)).toEqual(state)
  })

  it('round-trips an empty state', () => {
    expect(parseListUrl(serializeListUrl({ page: 0, filters: {} }), options)).toEqual({
      page: 0,
      filters: {},
    })
  })

  it('resets the page when filters or search change', () => {
    const prev = { q: 'a', page: 4, filters: { status: 'active' } }
    expect(setListFilter(prev, 'status', 'suspended').page).toBe(0)
    expect(setListFilter(prev, 'status', '').filters).toEqual({})
    expect(setListSearch(prev, 'b').page).toBe(0)
    expect(setListPage(prev, 1).page).toBe(1)
  })
})