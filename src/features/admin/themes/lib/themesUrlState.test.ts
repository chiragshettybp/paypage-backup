import { describe, expect, it } from 'vitest'
import {
  parseThemesListUrl,
  serializeThemesListUrl,
  setThemePage,
  setThemeSearch,
  setThemeStatus,
} from './themesUrlState'

function params(entries: readonly (readonly [string, string])[]): URLSearchParams {
  return new URLSearchParams(entries as unknown as string[][])
}

describe('themes list URL state', () => {
  it('parses an empty query to defaults', () => {
    const state = parseThemesListUrl(new URLSearchParams(''))
    expect(state).toEqual({ page: 0, filters: {} })
    expect(state.q).toBeUndefined()
  })

  it('parses q, status and page', () => {
    const state = parseThemesListUrl(params([['q', 'coral'], ['status', 'draft'], ['page', '2']]))
    expect(state.q).toBe('coral')
    expect(state.filters.status).toBe('draft')
    expect(state.page).toBe(2)
  })

  it('rejects unknown statuses and negative/NaN pages', () => {
    const state = parseThemesListUrl(params([['status', 'hot'], ['page', '-3']]))
    expect(state.filters.status ?? 'all').toBe('all')
    expect(state.page).toBe(0)
  })

  it('serializes the default state back to the theme view', () => {
    expect(serializeThemesListUrl({ page: 0, filters: {} }).toString()).toBe('view=themes')
  })

  it('serializes q, status and page alongside the theme view', () => {
    expect(
      serializeThemesListUrl({ q: 'coral', page: 2, filters: { status: 'draft' } }).toString(),
    ).toBe('q=coral&page=2&status=draft&view=themes')
  })

  it('setThemeSearch preserves the status filter and resets the page', () => {
    const prev = parseThemesListUrl(params([['status', 'published'], ['page', '3']]))
    const next = setThemeSearch(prev, '  paypage  ')
    expect(next.q).toBe('paypage')
    expect(next.filters.status).toBe('published')
    expect(next.page).toBe(0)
  })

  it('setThemeStatus clears the filter value when empty', () => {
    const prev = parseThemesListUrl(params([['status', 'draft']]))
    expect(setThemeStatus(prev, '').filters.status).toBeUndefined()
    expect(setThemeStatus(prev, 'archived').filters.status).toBe('archived')
  })

  it('setThemePage clamps to zero', () => {
    expect(setThemePage(parseThemesListUrl(new URLSearchParams('')), -1).page).toBe(0)
  })
})