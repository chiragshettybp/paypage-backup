import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { ClipEarningsHeader } from '../ClipEarningsHeader'
import type { ClipClippedSummary } from '../../lib/types'

const h = vi.hoisted(() => ({
  summary: {
    isLoading: false,
    isError: false,
    data: undefined as ClipClippedSummary | undefined,
  },
}))

vi.mock('../../hooks/useBrowseClipCampaigns', () => ({
  useClippedSummary: () => h.summary,
}))

function loaded(data: ClipClippedSummary) {
  h.summary = { isLoading: false, isError: false, data }
}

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

afterEach(() => {
  cleanup()
  h.summary = { isLoading: false, isError: false, data: undefined }
})

describe('ClipEarningsHeader', () => {
  it('renders nothing while the summary is loading', () => {
    h.summary = { isLoading: true, isError: false, data: undefined }
    const { container } = render(<ClipEarningsHeader />)
    expect(container).toBeEmptyDOMElement()
  })

  it('renders nothing when the summary errored', () => {
    h.summary = { isLoading: false, isError: true, data: undefined }
    const { container } = render(<ClipEarningsHeader />)
    expect(container).toBeEmptyDOMElement()
  })

  it('renders nothing for a creator who has never joined a campaign', () => {
    loaded(makeSummary({ campaigns_joined: 0 }))
    const { container } = render(<ClipEarningsHeader />)
    expect(container).toBeEmptyDOMElement()
  })

  it('shows the five tiles with the server figures, not client totals', () => {
    loaded(makeSummary())
    render(<ClipEarningsHeader />)

    expect(screen.getByText('Campaigns joined')).toBeInTheDocument()
    expect(screen.getByText('Clips submitted')).toBeInTheDocument()
    expect(screen.getByText('Total earned')).toBeInTheDocument()
    expect(screen.getByText('Locked')).toBeInTheDocument()
    expect(screen.getByText('Available to withdraw')).toBeInTheDocument()

    expect(screen.getByText('₹1,100.00')).toBeInTheDocument()
    expect(screen.getByText('₹600.00')).toBeInTheDocument()
    expect(screen.getByText('₹500.00')).toBeInTheDocument()
    expect(screen.getByText('2 approved · 1 rejected')).toBeInTheDocument()
    expect(screen.getByText('participations in clipping campaigns')).toBeInTheDocument()
  })

  it('singularises the participation hint', () => {
    loaded(makeSummary({ campaigns_joined: 1 }))
    render(<ClipEarningsHeader />)
    expect(screen.getByText('participation in clipping campaigns')).toBeInTheDocument()
  })
})