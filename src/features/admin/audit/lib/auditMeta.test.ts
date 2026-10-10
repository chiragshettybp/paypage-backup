import { describe, expect, it } from 'vitest'
import {
  AUDIT_ACTION_OPTIONS,
  AUDIT_ENTITY_OPTIONS,
  auditActionGroup,
  auditActionMeta,
  auditDiffRows,
  auditEntityMeta,
  describeAuditChange,
} from './auditMeta'

describe('auditActionMeta', () => {
  it('groups every emitted action into its category', () => {
    expect(auditActionGroup('admin.creator.suspend')).toBe('governance')
    expect(auditActionGroup('admin.creator.role_change')).toBe('governance')
    expect(auditActionGroup('admin.theme.publish')).toBe('themes')
    expect(auditActionGroup('admin.product.moderate')).toBe('catalogue')
    expect(auditActionGroup('admin.session.moderate')).toBe('catalogue')
    expect(auditActionGroup('admin.payment.capture')).toBe('money')
    expect(auditActionGroup('admin.booking.complete')).toBe('money')
    expect(auditActionGroup('admin.withdrawal.approve')).toBe('money')
    expect(auditActionGroup('admin.adjustment.add')).toBe('money')
    expect(auditActionGroup('admin.reconciliation.resolve')).toBe('money')
    expect(auditActionGroup('admin.settings.update')).toBe('money')
    expect(auditActionGroup('admin.pin.set')).toBe('security')
    expect(auditActionGroup('admin.token_secret.rotate')).toBe('security')
  })

  it('labels known actions and falls back to slate for unknown ones', () => {
    const meta = auditActionMeta('admin.withdrawal.reject')
    expect(meta.label).toBe('Withdrawal rejected')
    expect(meta.tone).toBe('red')
    expect(meta.groupLabel).toBe('Money-moving')

    const unknown = auditActionMeta('admin.future.something')
    expect(unknown).toEqual({
      group: 'money',
      groupLabel: 'Money-moving',
      tone: 'slate',
      label: 'admin.future.something',
    })
  })

  it('covers every action the option dropdown exposes and one per category', () => {
    const groups = new Set(AUDIT_ACTION_OPTIONS.map((o) => o.group))
    expect(AUDIT_ACTION_OPTIONS.length).toBeGreaterThan(20)
    expect(groups).toContain('money')
    expect(groups).toContain('governance')
    expect(groups).toContain('catalogue')
    expect(groups).toContain('themes')
    expect(groups).toContain('security')
  })

  it('labels every clipping action emitted by the clip RPCs', () => {
    expect(auditActionMeta('campaign.create')).toEqual({
      group: 'catalogue',
      groupLabel: 'Catalogue moderation',
      tone: 'blue',
      label: 'Campaign created',
    })
    expect(auditActionMeta('campaign.update').label).toBe('Campaign updated')
    expect(auditActionMeta('campaign.publish').label).toBe('Campaign published')
    expect(auditActionMeta('campaign.pause').label).toBe('Campaign paused')
    expect(auditActionMeta('campaign.delete').tone).toBe('red')
    // Close unlocks real creator money, so it reads as a money act.
    expect(auditActionGroup('campaign.clip.close')).toBe('money')
    expect(auditActionMeta('campaign.clip.close').label).toBe('Campaign closed')
    expect(auditActionMeta('campaign.remove_participant').label).toBe('Participant removed')
    expect(auditActionMeta('admin.clip.code_rotate').label).toBe('Clip code rotated')
    expect(auditActionMeta('admin.clip.approve').label).toBe('Clip approved')
    expect(auditActionMeta('admin.clip.set_views').label).toBe('Valid views recorded')
    expect(auditActionMeta('admin.clip.reject').label).toBe('Clip rejected')
    expect(auditActionMeta('admin.clip.defer').label).toBe('Clip deferred')
  })

  it('maps every entity type used by admin RPC writes', () => {
    for (const option of AUDIT_ENTITY_OPTIONS) {
      const meta = auditEntityMeta(option.value)
      expect(meta.label).toBe(option.value)
    }
    expect(auditEntityMeta('not-an-entity').label).toBe('not-an-entity')
  })
})

describe('auditDiffRows', () => {
  it('unions before/after keys and marks only differing fields', () => {
    const rows = auditDiffRows({
      before: { status: 'pending', amount: 100 },
      after: { status: 'paid', amount: 100 },
    })
    expect(rows).toEqual([
      { field: 'status', before: 'pending', after: 'paid', changed: true },
      { field: 'amount', before: 100, after: 100, changed: false },
    ])
  })

  it('adds flat scalar details outside the before/after block', () => {
    const rows = auditDiffRows({ note: 'reason', amount: 2500 })
    expect(rows).toEqual([
      { field: 'note', before: undefined, after: 'reason', changed: true },
      { field: 'amount', before: undefined, after: 2500, changed: true },
    ])
  })

  it('treats non-object / null details as no diff', () => {
    expect(auditDiffRows(null)).toEqual([])
    expect(auditDiffRows('nope')).toEqual([])
    expect(auditDiffRows([1, 2])).toEqual([])
  })
})

describe('describeAuditChange', () => {
  it('summarises boolean and string before/after transitions', () => {
    expect(
      describeAuditChange({
        before: { is_featured: true },
        after: { is_featured: false },
      }),
    ).toBe('is_featured: true → false')
  })

  it('joins multiple changed fields with a separator', () => {
    expect(
      describeAuditChange({
        before: { status: 'draft' },
        after: { status: 'published', published_at: '2026-09-24T00:00:00Z' },
      }),
    ).toBe('status: draft → published · published_at: 2026-09-24T00:00:00Z')
  })

  it('describes flat fields and returns null when nothing renders', () => {
    expect(describeAuditChange({ reason: 'overpaid', amount: 1000 })).toBe(
      'reason: overpaid · amount: 1000',
    )
    expect(describeAuditChange(null)).toBeNull()
    expect(describeAuditChange({})).toBeNull()
    expect(describeAuditChange({ before: {}, after: {} })).toBeNull()
  })
})