import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import { EarningsView } from '../EarningsView'
import type { ClipClippedSummary } from '../../../clips/lib/types'
import type { BalanceSummary } from '../../../../lib/types'

const h = vi.hoisted(() => ({
  balance: { isLoading: false, isError: false, isFetching: false, data: undefined as BalanceSummary | undefined, refetch: vi.fn() },
  clipped: { isLoading: false, isError: false, data: undefined as ClipClippedSummary | undefined },
  transactions: { isLoading: false, isError: false, data: undefined as { rows: unknown[]; total: number } | undefined, refetch: vi.fn() },
}))

vi.mock('../../../finance/hooks/useBalance', () => ({ useBalance: () => h.balance }))
vi.mock('../../../clips/hooks/useBrowseClipCampaigns', () => ({ useClippedSummary: () => h.clipped }))
vi.mock('../../hooks/useTransactions', () => ({ useTransactions: () => h.transactions }))

function makeSummary(overrides: Partial<ClipClippedSummary> = {}): ClipClippedSummary {
  return {
    ok: true,
    creator_id: 'creator-1',
    campaigns_joined: 2,
    active_campaigns: 1,
    clips_submitted: 3,
    clips_approved: 2,
    approved_clips: 2,
    clips_rejected: 1,
    pending_clips: 0,
    earned_total: 1100,
    total_earned: 1100,
    locked_total: 600,
    unlocked_total: 500,
    spendable_balance: 500,
    campaigns: [],
    ...overrides,
  }
}

function makeBalance(overrides: Partial<BalanceSummary> = {}): BalanceSummary {
  return {
    ok: true,
    creator_id: 'creator-1',
    available: 1100,
    pending: 0,
    total_earned: 1100,
    invariant_ok: true,
    ...overrides,
  } as BalanceSummary
}

function loaded() {
  h.balance = { isLoading: false, isError: false, isFetching: false, data: makeBalance(), refetch: vi.fn() }
  h.clipped = { isLoading: false, isError: false, data: makeSummary() }
  h.transactions = { isLoading: false, isError: false, data: { rows: [], total: 0 }, refetch: vi.fn() }
}

afterEach(() => {
  cleanup()
  h.balance = { isLoading: false, isError: false, isFetching: false, data: undefined, refetch: vi.fn() }
  h.clipped = { isLoading: false, isError: false, data: undefined }
  h.transactions = { isLoading: false, isError: false, data: undefined, refetch: vi.fn() }
})

describe('EarningsView — Phase 9 Clips block', () => {
  it('shows no Clips block while the clipping summary is loading', () => {
    loaded()
    h.clipped = { isLoading: true, isError: false, data: undefined }
    render(<EarningsView />)
    expect(screen.queryByRole('heading', { name: 'Clips' })).not.toBeInTheDocument()
  })

  it('shows no Clips block when the clipping summary errored (degrades to pre-Phase-9 page)', () => {
    loaded()
    h.clipped = { isLoading: false, isError: true, data: undefined }
    render(<EarningsView />)
    expect(screen.queryByRole('heading', { name: 'Clips' })).not.toBeInTheDocument()
  })

  it('shows no Clips block for a creator with no clipping history', () => {
    loaded()
    h.clipped = { isLoading: false, isError: false, data: makeSummary({ campaigns_joined: 0 }) }
    render(<EarningsView />)
    expect(screen.queryByRole('heading', { name: 'Clips' })).not.toBeInTheDocument()
  })

  it('renders the earned / locked / available trio from the server figures', () => {
    loaded()
    render(<EarningsView />)

    const clips = screen.getByRole('region', { name: 'Clipping earnings' })
    expect(clips).toBeInTheDocument()
    expect(within(clips).getByText('Earned from clips')).toBeInTheDocument()
    expect(within(clips).getByText('₹1,100.00')).toBeInTheDocument()
    expect(within(clips).getByText('Approved clip rewards to date')).toBeInTheDocument()
    expect(within(clips).getByText('Locked clip rewards')).toBeInTheDocument()
    expect(within(clips).getByText('₹600.00')).toBeInTheDocument()
    expect(
      within(clips).getByText('Unlocks when you stop the campaign or the admin closes it'),
    ).toBeInTheDocument()
    expect(within(clips).getByText('Available to withdraw')).toBeInTheDocument()
    expect(within(clips).getByText('₹500.00')).toBeInTheDocument()
    expect(within(clips).getByText('Available balance after locked clip rewards')).toBeInTheDocument()
  })

  it('omits the Locked card when there is nothing locked, without empty lock copy', () => {
    loaded()
    h.clipped = { isLoading: false, isError: false, data: makeSummary({ locked_total: 0, spendable_balance: 1100 }) }
    render(<EarningsView />)

    expect(screen.getByRole('heading', { name: 'Clips' })).toBeInTheDocument()
    expect(screen.getByText('Earned from clips')).toBeInTheDocument()
    expect(screen.getByText('Available to withdraw')).toBeInTheDocument()
    expect(screen.queryByText('Locked clip rewards')).not.toBeInTheDocument()
    expect(screen.queryByText(/Unlocks when you stop/)).not.toBeInTheDocument()
  })
})