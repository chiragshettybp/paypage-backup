import { describe, expect, it } from 'vitest'
import {
  parseSessionsListUrl,
  serializeSessionsListUrl,
  setSessionsPage,
  setSessionsSearch,
  setSessionsStatus,
} from './sessionsUrlState'

function params(qs: string): URLSearchParams {
  return new URLSearchParams(qs)
}

const EMPTY = { q: undefined, from: undefined, to: undefined, page: 0, filters: {} }

describe('sessions catalogue URL state', () => {
  it('parses defaults for an empty query string', () => {
    expect(parseSessionsListUrl(params(''))).toEqual(EMPTY)
  })

  it('parses search, status and page', () => {
    expect(parseSessionsListUrl(params('q=reiki&status=active&page=3'))).toEqual({
      q: 'reiki',
      page: 3,
      filters: { status: 'active' },
    })
  })

  it('drops unknown status values so stale links stay safe', () => {
    const state = parseSessionsListUrl(params('status=not-a-status&q=x'))
    expect(state.filters).toEqual({})
    expect(state.q).toBe('x')
  })

  it('round-trips parse(serialize(state))', () => {
    const state = { q: 'workshop', page: 1, filters: { status: 'archived' } }
    expect(parseSessionsListUrl(serializeSessionsListUrl(state))).toEqual(state)
  })

  it('resets the page when search or status change', () => {
    const prev = { q: 'a', page: 4, filters: { status: 'active' } }
    expect(setSessionsSearch(prev, 'b').page).toBe(0)
    expect(setSessionsStatus(prev, 'archived').filters).toEqual({ status: 'archived' })
    expect(setSessionsStatus(prev, 'archived').page).toBe(0)
    expect(setSessionsStatus(prev, '').filters).toEqual({})
    expect(setSessionsPage(prev, 1).page).toBe(1)
  })
})