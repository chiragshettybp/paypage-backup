import { describe, expect, it } from 'vitest'
import {
  parseReconciliationListUrl,
  serializeReconciliationListUrl,
  setReconciliationKind,
  setReconciliationPage,
  setReconciliationStatus,
} from './reconciliationUrlState'

function params(qs: string): URLSearchParams {
  return new URLSearchParams(qs)
}

describe('reconciliation URL state', () => {
  it('parses defaults for an empty query string', () => {
    expect(parseReconciliationListUrl(params(''))).toEqual({ q: undefined, page: 0, filters: {} })
  })

  it('parses status, kind and page', () => {
    const state = parseReconciliationListUrl(params('status=open&kind=fee_snapshot&page=2'))
    expect(state).toEqual({
      q: undefined,
      page: 2,
      filters: { status: 'open', kind: 'fee_snapshot' },
    })
  })

  it('drops unknown status and kind values so stale links stay safe', () => {
    const state = parseReconciliationListUrl(params('status=processing&kind=not_a_kind'))
    expect(state.filters).toEqual({})
  })

  it('round-trips parse(serialize(state)) === state', () => {
    const state = {
      q: undefined,
      page: 1,
      filters: { status: 'resolved', kind: 'withdrawal_debits' },
    } as const
    expect(parseReconciliationListUrl(serializeReconciliationListUrl(state))).toEqual(state)
  })

  it('clearing a filter removes it from the serialized output', () => {
    const cleared = setReconciliationStatus({ q: undefined, page: 0, filters: { status: 'all' } }, '')
    expect(cleared.filters.status).toBeUndefined()
    expect(serializeReconciliationListUrl(cleared).toString()).toBe('')
  })

  it('resets the page when filters change, keeps it on page change', () => {
    const prev = { q: undefined, page: 4, filters: { status: 'open' } }
    expect(setReconciliationStatus(prev, 'resolved').page).toBe(0)
    expect(setReconciliationKind(prev, 'orphan_payments').filters.kind).toBe('orphan_payments')
    expect(setReconciliationPage(prev, 1).page).toBe(1)
    expect(setReconciliationPage(prev, 1).filters.status).toBe('open')
  })
})