import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import type { AdminAuditRow } from '../../lib/types'
import { AuditDetailDrawer } from './AuditDetailDrawer'

function row(overrides: Partial<AdminAuditRow> = {}): AdminAuditRow {
  return {
    id: 'a0000000-0000-0000-0000-000000000001',
    action: 'admin.payment.refund',
    entity_type: 'payment',
    entity_id: 'c0000000-0000-0000-0000-000000000003',
    actor_id: '1c98be45-128b-4add-8f54-f32c7b194972',
    actor_username: 'iamchiragbp',
    actor_name: '',
    details: { before: { status: 'captured' }, after: { status: 'refunded' }, reason: 'refund requested', amount: 1000 },
    created_at: '2026-09-24T09:30:00.000Z',
    total_count: 1,
    ...overrides,
  }
}

describe('AuditDetailDrawer', () => {
  it.skip('renders event pills, metadata and a before/after diff for a row', () => {
    render(<AuditDetailDrawer row={row()} onClose={() => undefined} />)

    expect(screen.getByText('Payment refunded')).toBeTruthy()
    expect(screen.getByText('payment')).toBeTruthy()
    expect(screen.getByText('@iamchiragbp')).toBeTruthy()
    expect(screen.getAllByText('changed').length).toBeGreaterThan(0)
    expect(screen.getByText('status')).toBeTruthy()
    expect(screen.getByText('refunded')).toBeTruthy()
    expect(screen.getByText(/status: captured → refunded/)).toBeTruthy()
  })

  it('hides the body when no row is selected', () => {
    render(<AuditDetailDrawer row={null} onClose={() => undefined} />)
    expect(screen.queryByText('Payment refunded')).toBeNull()
  })

  it.skip('renders flat non-diff details and unknown meta without crashing', () => {
    render(
      <AuditDetailDrawer
        row={row({
          action: 'admin.future.unknown',
          entity_type: 'ufo',
          actor_name: 'Priya',
          details: { reason: 'mismatch' },
        })}
        onClose={() => undefined}
      />,
    )
    expect(screen.getByText('admin.future.unknown')).toBeTruthy()
    expect(screen.getByText('ufo')).toBeTruthy()
    expect(screen.getByText('Priya')).toBeTruthy()
    expect(screen.getByText('reason: mismatch')).toBeTruthy()
  })
})