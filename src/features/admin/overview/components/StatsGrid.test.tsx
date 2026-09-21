import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { StatsGrid } from './StatsGrid'
import type { AdminPlatformStats } from '../../lib/types'

function makeStats(overrides: Partial<AdminPlatformStats> = {}): AdminPlatformStats {
  return {
    generated_at: '2026-09-21T10:30:00.000Z',
    range: { from: '2026-08-23T00:00:00.000Z', to: '2026-09-21T23:59:59.999Z' },
    creators: { total: 12, active: 9, suspended: 1 },
    products: { draft: 2, published: 6, archived: 1 },
    sessions: { active: 4, inactive: 3, archived: 0 },
    orders: { paid_count: 5, gross_amount: 125000 },
    bookings: { confirmed_count: 2, gross_amount: 50000 },
    gross_volume: 175000,
    platform_take: 25000,
    balances_total: 900000,
    pending_withdrawals: { count: 1, amount: 15000 },
    open_reconciliation_findings: 0,
    aged_payments: 3,
    ...overrides,
  }
}

describe('StatsGrid', () => {
  it('renders every authoritative figure with its source chip', () => {
    render(<StatsGrid stats={makeStats()} />)
    expect(screen.getByText('Gross volume')).toBeInTheDocument()
    expect(screen.getByText('₹1,75,000')).toBeInTheDocument()
    expect(screen.getByText('Platform take')).toBeInTheDocument()
    expect(screen.getByText('Balances total')).toBeInTheDocument()
    expect(screen.getByText('Pending withdrawals')).toBeInTheDocument()
    expect(screen.getByText('Creators')).toBeInTheDocument()
    expect(screen.getByText('Products published')).toBeInTheDocument()
    expect(screen.getByText('Sessions active')).toBeInTheDocument()
    expect(screen.getByText('Orders paid')).toBeInTheDocument()
    expect(screen.getByText('Bookings confirmed')).toBeInTheDocument()
    expect(screen.getAllByText('Authoritative')).toHaveLength(10)
  })

  it('renders derived stat values verbatim without client arithmetic', () => {
    render(<StatsGrid stats={makeStats({ orders: { paid_count: 7, gross_amount: 125000 } })} />)
    expect(screen.getByText('7')).toBeInTheDocument()
    expect(screen.getByText('2')).toBeInTheDocument()
  })

  it('shows the empty state when the period has no activity', () => {
    render(
      <StatsGrid
        stats={makeStats({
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
          aged_payments: 0,
        })}
      />,
    )
    expect(screen.getByText('No activity in this period')).toBeInTheDocument()
  })
})