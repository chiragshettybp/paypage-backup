import { describe, expect, it } from 'vitest'
import {
  parseAuditListUrl,
  serializeAuditListUrl,
  setAuditAction,
  setAuditActor,
  setAuditDateRange,
  setAuditEntity,
  setAuditPage,
  setAuditSearch,
} from './auditUrlState'

function params(qs: string): URLSearchParams {
  return new URLSearchParams(qs)
}

describe('audit log URL state', () => {
  it('parses defaults for an empty query string', () => {
    expect(parseAuditListUrl(params(''))).toEqual({
      page: 0,
      filters: {},
      action: '',
      actor: '',
      entity: '',
    })
  })

  it('parses search, filters, entity, actor, date range and page', () => {
    const state = parseAuditListUrl(
      params(
        'q=refund&action=admin.payment.refund&entity=payment&actor=iamchiragbp&from=2026-09-01&to=2026-09-24&page=3',
      ),
    )
    expect(state).toEqual({
      q: 'refund',
      page: 3,
      from: '2026-09-01',
      to: '2026-09-24',
      filters: { action: 'admin.payment.refund' },
      action: 'admin.payment.refund',
      actor: 'iamchiragbp',
      entity: 'payment',
    })
  })

  it('drops unknown action and entity values so stale links stay safe', () => {
    const state = parseAuditListUrl(params('action=admin.nonsense.run&entity=ufo'))
    expect(state.action).toBe('')
    expect(state.entity).toBe('')
    expect(state.filters).toEqual({})
  })

  it('round-trips parse(serialize(state)) === state', () => {
    const state: ReturnType<typeof parseAuditListUrl> = {
      q: '@skyline',
      page: 2,
      from: '2026-09-01',
      to: '2026-09-24',
      filters: { action: 'admin.creator.suspend' },
      action: 'admin.creator.suspend',
      actor: 'priya',
      entity: 'profile',
    }
    expect(parseAuditListUrl(serializeAuditListUrl(state))).toEqual(state)
  })

  it('resets the page when search, filters or ranges change but keeps siblings', () => {
    const prev = parseAuditListUrl(params('q=a&action=admin.theme.save&entity=theme&actor=bo&page=4'))
    expect(setAuditSearch(prev, 'b').page).toBe(0)
    expect(setAuditSearch(prev, 'b').actor).toBe('bo')
    expect(setAuditAction(prev, 'admin.theme.publish').page).toBe(0)
    expect(setAuditEntity(prev, 'product').page).toBe(0)
    expect(setAuditActor(prev, 'zo').page).toBe(0)
    expect(setAuditDateRange(prev, '2026-09-01', '2026-09-24').page).toBe(0)
    expect(setAuditPage(prev, 1).page).toBe(1)
  })
})