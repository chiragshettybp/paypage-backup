import { describe, expect, it, vi } from 'vitest'
import type { QueryClient } from '@tanstack/react-query'
import {
  ADMIN_REALTIME_WATCHED_TABLES,
  adminRealtimeRegistry,
  invalidateCreatorRealtime,
} from './invalidation'

/**
 * Phase 16 acceptance #2: watched-table events invalidate exactly the right
 * query keys — no blanket invalidateAdmin — and no redundant cross-surface
 * refetches. #3: registry completeness (every watched table maps to a
 * registration, and the registry is the single source the channel wiring
 * reads).
 */

function prefixesFrom(invalidate: (client: QueryClient) => void): string[] {
  const spy = vi.fn()
  const client = { invalidateQueries: spy } as unknown as QueryClient
  invalidate(client)
  return spy.mock.calls.map((call) => {
    const opts = call[0] as { queryKey: readonly unknown[] }
    return String(opts.queryKey[0])
  })
}

describe('admin realtime registry', () => {
  it('registry keys match the watched tables exactly (no orphans, no gaps)', () => {
    expect(Object.keys(adminRealtimeRegistry).sort()).toEqual([...ADMIN_REALTIME_WATCHED_TABLES].sort())
  })

  it('every watched table maps to an invalidation function', () => {
    for (const table of ADMIN_REALTIME_WATCHED_TABLES) {
      expect(typeof adminRealtimeRegistry[table].invalidate).toBe('function')
    }
  })

  it('the watched set includes every Phase 16 publication addition', () => {
    const phase16 = [
      'products',
      'sessions',
      'session_slots',
      'reconciliation_findings',
      'reconciliation_sweeps',
      'platform_settings',
    ]
    for (const table of phase16) {
      expect(ADMIN_REALTIME_WATCHED_TABLES).toContain(table)
    }
  })

  it('the watched set includes the creator profile table (D-006)', () => {
    // A suspension/role/visibility change must reach the open admin surfaces.
    expect(ADMIN_REALTIME_WATCHED_TABLES).toContain('profiles')
    expect(adminRealtimeRegistry.profiles.notice).toBeNull()
    expect(adminRealtimeRegistry.profiles.invalidate).toBe(invalidateCreatorRealtime)
    // Ordering mirrors the DB migration comment — keep the list explicit.
    expect(ADMIN_REALTIME_WATCHED_TABLES).toHaveLength(18)
  })

  it('the watched set includes the five clipping tables (Phase 11)', () => {
    for (const table of [
      'clip_campaigns',
      'clip_campaign_participants',
      'clips',
      'clip_reviews',
      'clip_rewards',
    ]) {
      expect(ADMIN_REALTIME_WATCHED_TABLES).toContain(table)
      expect(adminRealtimeRegistry[table as keyof typeof adminRealtimeRegistry].notice).toBeTruthy()
    }
  })

  it('platform_settings is registered as a quiet config write (no notice)', () => {
    expect(adminRealtimeRegistry.platform_settings.notice).toBeNull()
    for (const table of ADMIN_REALTIME_WATCHED_TABLES.filter(
      (t) => t !== 'platform_settings' && t !== 'profiles',
    )) {
      expect(adminRealtimeRegistry[table].notice).toBeTruthy()
    }
  })
})

describe('exact invalidation per watched table', () => {
  it('withdrawals refreshes only withdrawal, balance and transaction surfaces', () => {
    const got = prefixesFrom(adminRealtimeRegistry.withdrawals.invalidate).sort()
    expect(got).toEqual(
      [
        'admin-withdrawals',
        'admin-withdrawal',
        'admin-withdrawal-stats',
        'admin-balances',
        'admin-transactions',
        'admin-overview',
        'withdrawals',
        'balance',
        'transactions',
        'earnings',
      ].sort(),
    )
  })

  it('ledger_entries refreshes ledger/balance surfaces but never payments', () => {
    const got = prefixesFrom(adminRealtimeRegistry.ledger_entries.invalidate).sort()
    expect(got).toEqual(
      [
        'admin-transactions',
        'admin-transactions-totals',
        'admin-balances',
        'admin-balances-totals',
        'admin-overview',
        'balance',
        'transactions',
        'earnings',
      ].sort(),
    )
    expect(got).not.toContain('admin-payments')
    expect(got).not.toContain('orders')
  })

  it('payments refreshes payment/order/booking/aggregate surfaces, never the ledger feed', () => {
    const got = prefixesFrom(adminRealtimeRegistry.payments.invalidate).sort()
    expect(got).toEqual(
      [
        'admin-payments',
        'admin-payment',
        'admin-overview',
        'admin-revenue-summary',
        'admin-profit',
        'orders',
        'bookings',
        'balance',
        'earnings',
      ].sort(),
    )
    expect(got).not.toContain('admin-transactions')
    expect(got).not.toContain('admin-transactions-totals')
  })

  it('orders refreshes order/creator/reporting surfaces, never payments or bookings', () => {
    const got = prefixesFrom(adminRealtimeRegistry.orders.invalidate).sort()
    expect(got).toEqual(
      [
        'admin-orders',
        'admin-order',
        'admin-order-cohorts',
        'admin-overview',
        'admin-creators',
        'admin-creator',
        'admin-revenue-summary',
        'admin-profit',
        'orders',
      ].sort(),
    )
    expect(got).not.toContain('admin-payments')
    expect(got).not.toContain('admin-bookings')
    expect(got).not.toContain('bookings')
  })

  it('bookings refreshes booking/creator/reporting surfaces, never orders or payments', () => {
    const got = prefixesFrom(adminRealtimeRegistry.bookings.invalidate).sort()
    expect(got).toEqual(
      [
        'admin-bookings',
        'admin-booking',
        'admin-overview',
        'admin-creators',
        'admin-creator',
        'admin-revenue-summary',
        'admin-profit',
        'bookings',
      ].sort(),
    )
    expect(got).not.toContain('admin-orders')
    expect(got).not.toContain('orders')
    expect(got).not.toContain('admin-payments')
  })

  it('catalogue tables share the same exact expiry (products/sessions/session_slots)', () => {
    const expected = prefixesFrom(adminRealtimeRegistry.products.invalidate).sort()
    expect(expected).toEqual(
      [
        'admin-products',
        'admin-product',
        'admin-sessions',
        'admin-session',
        'admin-overview',
        'products',
        'sessions',
        'storefront',
        'storefront-header',
      ].sort(),
    )
    expect(prefixesFrom(adminRealtimeRegistry.sessions.invalidate).sort()).toEqual(expected)
    expect(prefixesFrom(adminRealtimeRegistry.session_slots.invalidate).sort()).toEqual(expected)
    expect(expected).not.toContain('admin-withdrawals')
    expect(expected).not.toContain('admin-payments')
  })

  it('reconciliation tables refresh findings + auto-restore surfaces, never catalogue', () => {
    const expected = prefixesFrom(adminRealtimeRegistry.reconciliation_findings.invalidate).sort()
    expect(expected).toEqual(
      [
        'admin-reconciliation-findings',
        'admin-payments',
        'admin-balances',
        'admin-transactions',
        'admin-transactions-totals',
        'admin-withdrawals',
        'admin-withdrawal-stats',
        'admin-overview',
      ].sort(),
    )
    expect(prefixesFrom(adminRealtimeRegistry.reconciliation_sweeps.invalidate).sort()).toEqual(expected)
    expect(expected).not.toContain('admin-products')
    expect(expected).not.toContain('admin-sessions')
  })

  it('platform_settings refreshes settings + profit only', () => {
    const got = prefixesFrom(adminRealtimeRegistry.platform_settings.invalidate).sort()
    expect(got).toEqual(['settings', 'admin-profit'].sort())
  })

  it('clipping tables refresh exactly their admin + creator surfaces (Phase 11)', () => {
    expect(prefixesFrom(adminRealtimeRegistry.clip_campaigns.invalidate).sort()).toEqual(
      [
        'admin-clip-campaigns',
        'admin-clip-campaign',
        'admin-clip-report',
        'clip-campaigns-browse',
        'clip-campaigns-mine',
      ].sort(),
    )
    expect(prefixesFrom(adminRealtimeRegistry.clip_campaign_participants.invalidate).sort()).toEqual(
      ['admin-clip-campaign', 'clip-campaigns-mine'].sort(),
    )
    const clipSurfaces = ['admin-clip-queue', 'admin-clip', 'clips-mine', 'clip-history'].sort()
    expect(prefixesFrom(adminRealtimeRegistry.clips.invalidate).sort()).toEqual(clipSurfaces)
    expect(prefixesFrom(adminRealtimeRegistry.clip_reviews.invalidate).sort()).toEqual(clipSurfaces)
    expect(prefixesFrom(adminRealtimeRegistry.clip_rewards.invalidate).sort()).toEqual(
      [
        'admin-clip-campaign',
        'admin-clip-report',
        'clips-mine',
        'clips-summary',
        'balance',
        'transactions',
        'earnings',
      ].sort(),
    )
    // Clipping never touches the commerce or finance-admin aggregates.
    for (const table of [
      'clip_campaigns',
      'clip_campaign_participants',
      'clips',
      'clip_reviews',
      'clip_rewards',
    ] as const) {
      const got = prefixesFrom(adminRealtimeRegistry[table].invalidate)
      expect(got).not.toContain('admin-orders')
      expect(got).not.toContain('admin-payments')
      expect(got).not.toContain('admin-profit')
    }
  })
})