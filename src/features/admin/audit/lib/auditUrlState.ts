import {
  parseListUrl,
  serializeListUrl,
  setListDateRange,
  setListFilter,
  setListPage,
  setListSearch,
  type ListUrlOptions,
  type ListUrlState,
} from '../../../../lib/listUrlState'
import { AUDIT_ACTION_OPTIONS, AUDIT_ENTITY_OPTIONS } from './auditMeta'

/**
 * URL-state contract for the Audit Log (/admin?view=audit):
 * q = free-text (action / entity / id / actor contact), action ∈ the known
 * admin.* action names, entity ∈ entity_type, actor = username/name/email
 * fragment, from/to = yyyy-mm-dd day bounds, page = 0-based. Unknown values
 * are dropped so a stale link never crashes the page.
 */
export interface AuditListUrlState extends ListUrlState {
  action: string
  actor: string
  entity: string
}

const OPTIONS: ListUrlOptions = {
  filters: [{ key: 'action', values: AUDIT_ACTION_OPTIONS.map((option) => option.value) }],
}

const ENTITY_VALUES = new Set(AUDIT_ENTITY_OPTIONS.map((option) => option.value))

function readScalar(searchParams: URLSearchParams, key: string): string {
  return searchParams.get(key)?.trim() ?? ''
}

export function parseAuditListUrl(searchParams: URLSearchParams): AuditListUrlState {
  const base = parseListUrl(searchParams, OPTIONS)
  const entity = ENTITY_VALUES.has(readScalar(searchParams, 'entity'))
    ? readScalar(searchParams, 'entity')
    : ''
  const actor = readScalar(searchParams, 'actor')
  return { ...base, entity, actor, action: base.filters.action ?? '' }
}

export function serializeAuditListUrl(state: AuditListUrlState): URLSearchParams {
  const params = serializeListUrl(state)
  if (state.entity) params.set('entity', state.entity)
  if (state.actor) params.set('actor', state.actor)
  return params
}

export function setAuditSearch(prev: AuditListUrlState, q: string): AuditListUrlState {
  return { ...setListSearch(prev, q), action: prev.action, entity: prev.entity, actor: prev.actor }
}

export function setAuditAction(prev: AuditListUrlState, action: string): AuditListUrlState {
  const next = setListFilter(prev, 'action', action)
  return { ...next, action: next.filters.action ?? '', entity: prev.entity, actor: prev.actor }
}

export function setAuditEntity(prev: AuditListUrlState, entity: string): AuditListUrlState {
  return { ...prev, page: 0, entity: entity.trim() }
}

export function setAuditActor(prev: AuditListUrlState, actor: string): AuditListUrlState {
  return { ...prev, page: 0, actor: actor.trim() }
}

export function setAuditDateRange(prev: AuditListUrlState, from?: string, to?: string): AuditListUrlState {
  return { ...setListDateRange(prev, from, to), action: prev.action, entity: prev.entity, actor: prev.actor }
}

export function setAuditPage(prev: AuditListUrlState, page: number): AuditListUrlState {
  return { ...setListPage(prev, page), action: prev.action, entity: prev.entity, actor: prev.actor }
}