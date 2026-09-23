import {
  parseListUrl,
  serializeListUrl,
  setListFilter,
  setListPage,
  type ListUrlOptions,
  type ListUrlState,
} from '../../../../lib/listUrlState'
import { RECONCILIATION_KINDS } from '../../lib/types'

/**
 * URL-state contract for the Reconciliation screen (/admin?view=reconciliation):
 * status ∈ {open, resolved, all} (empty = open), kind ∈ the eight check kinds
 * (empty = all kinds). No search or date range — the sweep is window-bound on
 * the server (max 90 days).
 */
export type ReconciliationListUrlState = ListUrlState

const OPTIONS: ListUrlOptions = {
  filters: [
    { key: 'status', values: ['all', 'open', 'resolved'] },
    { key: 'kind', values: RECONCILIATION_KINDS as readonly string[] },
  ],
}

export function parseReconciliationListUrl(searchParams: URLSearchParams): ReconciliationListUrlState {
  return parseListUrl(searchParams, OPTIONS)
}

export function serializeReconciliationListUrl(state: ReconciliationListUrlState): URLSearchParams {
  return serializeListUrl(state)
}

export function setReconciliationStatus(prev: ReconciliationListUrlState, status: string): ReconciliationListUrlState {
  return setListFilter(prev, 'status', status)
}

export function setReconciliationKind(prev: ReconciliationListUrlState, kind: string): ReconciliationListUrlState {
  return setListFilter(prev, 'kind', kind)
}

export function setReconciliationPage(prev: ReconciliationListUrlState, page: number): ReconciliationListUrlState {
  return setListPage(prev, page)
}