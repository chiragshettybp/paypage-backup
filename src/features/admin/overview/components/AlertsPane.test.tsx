import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { AlertsPane } from './AlertsPane'
import { deriveAlerts } from '../lib/alerts'
import type { AdminPlatformStats } from '../../lib/types'

function makeStats(overrides: Partial<AdminPlatformStats> = {}): AdminPlatformStats {
  return {
    generated_at: '2026-09-21T10:00:00.000Z',
    range: { from: '2026-08-23T00:00:00.000Z', to: '2026-09-21T23:59:59.999Z' },
    creators: { total: 0, active: 0, suspended: 0 },
    products: { draft: 0, published: 0, archived: 0 },
    sessions: { active: 0, inactive: 0, archived: 0 },
    orders: { paid_count: 0, gross_amount: 0 },
    bookings: { confirmed_count: 0, gross_amount: 0 },
    gross_volume: 0,
    platform_take: 0,
    balances_total: 0,
    pending_withdrawals: { count: 0, amount: 0 },
    open_reconciliation_findings: 0,
    aged_payments: 3,
    ...overrides,
  }
}

describe('AlertsPane', () => {
  it('renders every alert with its value and click-through link', () => {
    const alerts = deriveAlerts({
      stats: makeStats({ aged_payments: 3, open_reconciliation_findings: 2 }),
      approvedRows: [],
      now: new Date('2026-09-21T10:00:00.000Z').getTime(),
    })
    render(
      <MemoryRouter>
        <AlertsPane alerts={alerts} />
      </MemoryRouter>,
    )
    expect(screen.getByText('Operational alerts')).toBeInTheDocument()
    expect(screen.getByText('Payments awaiting completion')).toBeInTheDocument()
    expect(screen.getByText('Approved withdrawals pending payout')).toBeInTheDocument()
    expect(screen.getByText('Reconciliation findings')).toBeInTheDocument()
    expect(screen.getByText('Payment webhook strikes')).toBeInTheDocument()
    expect(screen.getAllByText('—').length).toBeGreaterThan(0)
  })

  it('links alerts to their resolving module pages', () => {
    const alerts = deriveAlerts({ stats: makeStats(), approvedRows: [], now: Date.now() })
    const { container } = render(
      <MemoryRouter>
        <AlertsPane alerts={alerts} />
      </MemoryRouter>,
    )
    const hrefs = Array.from(container.querySelectorAll('a[href]')).map((a) => a.getAttribute('href'))
    expect(hrefs).toContain('/admin?view=payments')
    expect(hrefs).toContain('/admin?view=withdrawals&status=approved')
    expect(hrefs).toContain('/admin?view=reconciliation')
  })

  it('shows a clear state when there is nothing to action', () => {
    const alerts = deriveAlerts({
      stats: makeStats({ aged_payments: 0, open_reconciliation_findings: 0 }),
      approvedRows: [],
      now: Date.now(),
    })
    render(
      <MemoryRouter>
        <AlertsPane alerts={alerts} />
      </MemoryRouter>,
    )
    expect(screen.getAllByText('Clear').length).toBe(3)
  })
})