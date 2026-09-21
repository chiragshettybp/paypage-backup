import { describe, expect, it } from 'vitest'
import { APPROVED_STALE_MS, CAPTURED_STALE_MS, deriveAlerts } from './alerts'
import type { AdminPlatformStats, AdminWithdrawal } from '../../lib/types'

const NOW = new Date('2026-09-21T10:00:00.000Z').getTime()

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
    aged_payments: 0,
    ...overrides,
  }
}

function approvedAt(reviewedAt: string | null): AdminWithdrawal {
  return { status: 'approved', reviewed_at: reviewedAt } as unknown as AdminWithdrawal
}

describe('alert thresholds', () => {
  it('uses 24h for captured-stale and 7 days for approved-stale', () => {
    expect(CAPTURED_STALE_MS).toBe(24 * 60 * 60 * 1000)
    expect(APPROVED_STALE_MS).toBe(7 * 24 * 60 * 60 * 1000)
  })
})

describe('deriveAlerts — payments captured', () => {
  it('flags aged payments with a count and danger severity', () => {
    const alerts = deriveAlerts({ stats: makeStats({ aged_payments: 3 }), approvedRows: [], now: NOW })
    const alert = alerts.find((a) => a.id === 'payments-captured')
    expect(alert?.value).toBe('3')
    expect(alert?.severity).toBe('danger')
    expect(alert?.href).toBe('/admin?view=payments')
    expect(alert?.detail).toMatch(/24h/)
  })

  it('reports clear when no captured payment is stale', () => {
    const alert = deriveAlerts({ stats: makeStats({ aged_payments: 0 }), approvedRows: [], now: NOW }).find(
      (a) => a.id === 'payments-captured',
    )
    expect(alert?.value).toBe('Clear')
    expect(alert?.severity).toBe('success')
  })
})

describe('deriveAlerts — approved withdrawals', () => {
  it('counts only queue rows older than 7 days', () => {
    const nowIso = new Date(NOW).toISOString()
    const eightDaysAgo = new Date(NOW - APPROVED_STALE_MS - 86_400_000).toISOString()
    const yesterday = new Date(NOW - 86_400_000).toISOString()
    const alerts = deriveAlerts({
      stats: makeStats(),
      approvedRows: [approvedAt(eightDaysAgo), approvedAt(yesterday), approvedAt(null), approvedAt(nowIso)],
      now: NOW,
    })
    const alert = alerts.find((a) => a.id === 'withdrawals-approved')
    expect(alert?.value).toBe('2')
    expect(alert?.severity).toBe('warning')
    expect(alert?.detail).toMatch(/7 days/)
    expect(alert?.href).toBe('/admin?view=withdrawals&status=approved')
  })

  it('reports clear when nothing is stale', () => {
    const yesterday = new Date(NOW - 86_400_000).toISOString()
    const alert = deriveAlerts({
      stats: makeStats(),
      approvedRows: [approvedAt(yesterday)],
      now: NOW,
    }).find((a) => a.id === 'withdrawals-approved')
    expect(alert?.value).toBe('Clear')
    expect(alert?.severity).toBe('success')
  })

  it('marks the alert unavailable when the queue could not be read', () => {
    const alert = deriveAlerts({
      stats: makeStats(),
      approvedRows: [],
      approvedUnavailable: true,
      now: NOW,
    }).find((a) => a.id === 'withdrawals-approved')
    expect(alert?.value).toBe('—')
    expect(alert?.available).toBe(false)
    expect(alert?.severity).toBe('info')
  })
})

describe('deriveAlerts — reconciliation and webhooks', () => {
  it('surfaces open reconciliation findings', () => {
    const alert = deriveAlerts({ stats: makeStats({ open_reconciliation_findings: 2 }), approvedRows: [], now: NOW }).find(
      (a) => a.id === 'reconciliation',
    )
    expect(alert?.value).toBe('2')
    expect(alert?.severity).toBe('warning')
    expect(alert?.href).toBe('/admin?view=reconciliation')
  })

  it('renders webhook strikes as an unavailable guard', () => {
    const webhook = deriveAlerts({ stats: makeStats(), approvedRows: [], now: NOW }).find(
      (a) => a.id === 'payment-webhooks',
    )
    expect(webhook?.value).toBe('—')
    expect(webhook?.available).toBe(false)
    expect(webhook?.severity).toBe('info')
  })
})