import { describe, expect, it } from 'vitest'
import {
  reconciliationActionExplanation,
  reconciliationAutoActionMeta,
  reconciliationDetailsNote,
  reconciliationEntityTypeLabel,
  reconciliationKindMeta,
  reconciliationSeverityMeta,
} from './reconciliationMeta'
import type { ReconciliationFindingRow } from '../../lib/types'

function row(overrides: Partial<ReconciliationFindingRow>): ReconciliationFindingRow {
  return {
    id: 'f1',
    kind: 'fee_snapshot',
    severity: 'medium',
    entity_type: 'order',
    entity_id: 'o1',
    entity_label: null,
    details: { note: 'fee snapshot arithmetic broken or missing' },
    created_at: '2026-09-23T00:00:00.000Z',
    resolved_at: null,
    resolved_by: null,
    resolution: null,
    ...overrides,
  }
}

describe('reconciliation kind meta', () => {
  it('labels all eight kinds', () => {
    expect(reconciliationKindMeta('capture_coverage').label).toBe('Capture coverage')
    expect(reconciliationKindMeta('withdrawal_debits').label).toBe('Withdrawal debits')
    expect(reconciliationKindMeta('revenue_crosscheck').label).toBe('Revenue cross-check')
  })

  it('labels the five clipping money-integrity kinds', () => {
    expect(reconciliationKindMeta('clip_missing_ledger')).toEqual({
      tone: 'red',
      label: 'Clip reward without ledger',
    })
    expect(reconciliationKindMeta('clip_orphan_ledger')).toEqual({
      tone: 'red',
      label: 'Orphan clip ledger entry',
    })
    expect(reconciliationKindMeta('clip_reward_amount_mismatch')).toEqual({
      tone: 'red',
      label: 'Clip reward amount mismatch',
    })
    expect(reconciliationKindMeta('clip_budget_mismatch')).toEqual({
      tone: 'amber',
      label: 'Clip budget mismatch',
    })
    expect(reconciliationKindMeta('clip_locked_after_close')).toEqual({
      tone: 'amber',
      label: 'Locked after campaign close',
    })
    // Clipping findings resolve as manual notes: the sweep never repairs.
    for (const kind of [
      'clip_missing_ledger',
      'clip_orphan_ledger',
      'clip_reward_amount_mismatch',
      'clip_budget_mismatch',
      'clip_locked_after_close',
    ]) {
      expect(reconciliationActionExplanation(kind)).toContain('Manual note only')
    }
  })

  it('falls back to the raw value for unknown kinds', () => {
    expect(reconciliationKindMeta('nonsense').label).toBe('nonsense')
    expect(reconciliationKindMeta(undefined).label).toBe('Unknown')
  })
})

describe('reconciliation severity meta', () => {
  it('maps severities to tones', () => {
    expect(reconciliationSeverityMeta('critical').tone).toBe('red')
    expect(reconciliationSeverityMeta('high').tone).toBe('amber')
    expect(reconciliationSeverityMeta('medium').tone).toBe('blue')
    expect(reconciliationSeverityMeta('low').tone).toBe('slate')
  })
})

describe('reconciliation entity type labels', () => {
  it('labels the known entity types', () => {
    expect(reconciliationEntityTypeLabel('booking')).toBe('Booking')
    expect(reconciliationEntityTypeLabel('platform')).toBe('Platform')
    expect(reconciliationEntityTypeLabel('payment')).toBe('Payment')
  })

  it('labels the clipping entity types', () => {
    expect(reconciliationEntityTypeLabel('clip_campaign')).toBe('Clipping campaign')
    expect(reconciliationEntityTypeLabel('clip_reward')).toBe('Clip reward')
  })

  it('falls back to a dash', () => {
    expect(reconciliationEntityTypeLabel(null)).toBe('—')
  })
})

describe('reconciliation auto-action meta', () => {
  it('labels the intrinsic auto-actions', () => {
    expect(reconciliationAutoActionMeta('payment_refund').label).toBe('Refund payment')
    expect(reconciliationAutoActionMeta('fee_snapshot_repair').label).toBe('Repair fee snapshot')
    expect(reconciliationAutoActionMeta('manual').label).toBe('Manual note')
  })
})

describe('reconciliation detail notes', () => {
  it('prefers the stored note', () => {
    expect(reconciliationDetailsNote(row({ details: { note: 'nada matched' } }))).toBe('nada matched')
  })

  it('falls back to the first scalar value', () => {
    expect(reconciliationDetailsNote(row({ details: { withdrawal_id: 'w1', amount: 100 } }))).toBe('w1')
  })

  it('returns an empty string when details are empty', () => {
    expect(reconciliationDetailsNote(row({ details: {} }))).toBe('')
  })
})

describe('reconciliation action explanation', () => {
  it('flags money moves for eligible kinds', () => {
    expect(reconciliationActionExplanation('capture_coverage')).toContain('refunds the captured orphan payment')
    expect(reconciliationActionExplanation('orphan_payments')).toContain('fails the stuck')
    expect(reconciliationActionExplanation('fee_snapshot')).toContain('recomputes the stored fee snapshot')
  })

  it('flags manual-only resolution for everything else', () => {
    expect(reconciliationActionExplanation('ledger_invariant')).toContain('Manual note only')
    expect(reconciliationActionExplanation('withdrawal_debits')).toContain('Manual note only')
  })
})