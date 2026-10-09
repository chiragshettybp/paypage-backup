import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'

const fetchClipHistory = vi.hoisted(() => vi.fn())

vi.mock('../../lib/api', () => ({
  fetchClipHistory,
  fetchMyClips: vi.fn().mockResolvedValue([]),
  submitClip: vi.fn(),
}))

vi.mock('../../../../hooks/useAuth', () => ({
  useAuth: () => ({ user: { id: 'creator-1' } }),
}))

import { ClipSubmissionTable } from '../ClipSubmissionTable'
import type { ClipMyClipRow } from '../../lib/types'

function clip(overrides: Partial<ClipMyClipRow> = {}): ClipMyClipRow {
  return {
    id: 'clip-1',
    participation_id: 'part-1',
    campaign_id: 'camp-1',
    campaign_title: 'Diwali Reels',
    platform: 'instagram',
    url: 'https://instagram.com/reel/AbC123Xyz',
    canonical_url: 'https://instagram.com/reel/AbC123Xyz',
    status: 'pending',
    valid_views: null,
    clip_code_snapshot: '482913',
    reviewer_id: null,
    review_started_at: null,
    reviewed_by: null,
    submitted_at: '2026-10-01T10:00:00Z',
    rejection_reason: null,
    lapse_reason: null,
    is_claimed: false,
    reviewed_at: null,
    payout_per_1k_views: 50,
    max_reward_per_submission: 500,
    min_reward_threshold: 100,
    reward_amount: null,
    reward_capped: false,
    reward_rate: null,
    reward_status: null,
    ...overrides,
  }
}

function renderTable(clips: ClipMyClipRow[]) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <MemoryRouter>
      <QueryClientProvider client={client}>
        <ClipSubmissionTable clips={clips} isLoading={false} isError={false} />
      </QueryClientProvider>
    </MemoryRouter>,
  )
}

const toggle = (name: RegExp) => screen.getByRole('button', { name })

/**
 * The expansion model is the part of this table most likely to regress silently,
 * because a broken aria-expanded still looks correct. These assertions are on the
 * attribute pair, not on visibility.
 */
describe('ClipSubmissionTable', () => {
  it('says there is nothing submitted yet, rather than showing an empty table', () => {
    renderTable([])
    // getAllBy: the EmptyState heading and its description both open with the
    // same sentence, which is intentional - the heading works without the body.
    expect(screen.getAllByText(/no videos submitted yet/i).length).toBeGreaterThan(0)
    expect(screen.getByText(/publish a video with your code/i)).toBeInTheDocument()
  })

  it('starts collapsed with aria-expanded=false', () => {
    renderTable([clip()])
    expect(toggle(/show review history/i)).toHaveAttribute('aria-expanded', 'false')
  })

  it('flips aria-expanded on toggle and points aria-controls at the panel', () => {
    renderTable([clip()])
    const button = toggle(/show review history/i)
    const panelId = button.getAttribute('aria-controls')
    expect(panelId).toBeTruthy()

    fireEvent.click(button)

    expect(screen.getByRole('button', { name: /hide review history/i })).toHaveAttribute(
      'aria-expanded',
      'true',
    )
    expect(document.getElementById(panelId as string)).toBeInTheDocument()
  })

  it('does not fetch the history until a row is opened', () => {
    renderTable([clip({ id: 'a' }), clip({ id: 'b' }), clip({ id: 'c' })])
    // Three submissions listed, zero requests: opening the list is not an N+1.
    expect(fetchClipHistory).not.toHaveBeenCalled()
  })

  it('explains the empty trail instead of rendering nothing', async () => {
    fetchClipHistory.mockResolvedValue({ ok: true, clip: clip(), reviews: [] })
    renderTable([clip()])
    fireEvent.click(toggle(/show review history/i))
    expect(await screen.findByText(/in the review queue/i)).toBeInTheDocument()
  })

  it('keeps the video link tappable for a rejected clip', () => {
    renderTable([clip({ status: 'rejected', rejection_reason: 'code_missing' })])
    // A creator's first question after a rejection is "which video?".
    const link = screen.getByRole('link', { name: /view video/i })
    expect(link).toHaveAttribute('href', 'https://instagram.com/reel/AbC123Xyz')
  })

  it('shows the rejection reason as a sentence, not the admin enum code', () => {
    renderTable([clip({ status: 'rejected', rejection_reason: 'code_missing' })])
    expect(screen.getByText(/Rejected/)).toBeInTheDocument()
    // The row is the first thing a creator reads after a rejection, so the raw
    // `code_missing` must not be what they see.
    expect(screen.getByText(/not visible in the caption or description/i)).toBeInTheDocument()
    expect(screen.queryByText('code_missing')).not.toBeInTheDocument()
  })

  it('falls back to the raw reason for an unmapped enum value', () => {
    // Better a legible code than a blank line, but it must never be silently
    // swallowed - an unknown reason means the copy map needs updating.
    renderTable([clip({ status: 'rejected', rejection_reason: 'brand_new_reason' })])
    expect(screen.getByText('brand_new_reason')).toBeInTheDocument()
  })

  it('explains a lapse, which has no rejection reason to show', () => {
    renderTable([clip({ status: 'lapsed' })])
    expect(screen.getByText(/without reaching the minimum views/i)).toBeInTheDocument()
  })

  it('never renders a raw zero as a reward', () => {
    const { container } = renderTable([clip({ valid_views: null })])
    expect(container.textContent).toContain('pending review')
    expect(container.textContent).not.toMatch(/₹0\.00/)
  })

  // Phase 6 puts a real number behind the column that used to be `-`. The count
  // and the reward preview are separate claims, and only the preview is money.
  it('says views are not counted yet before an admin records any', () => {
    renderTable([clip({ valid_views: null })])
    expect(screen.getByText(/valid views not counted yet/i)).toBeInTheDocument()
    expect(screen.queryByText(/valid views recorded/i)).not.toBeInTheDocument()
  })

  it('shows the recorded figure as a count, never as money', () => {
    const { container } = renderTable([clip({ valid_views: 12_400 })])
    expect(screen.getByText('12,400')).toBeInTheDocument()
    expect(screen.getByText(/valid views recorded/i)).toBeInTheDocument()
    // The figure itself must not be dressed up as an amount.
    expect(container.textContent).not.toMatch(/₹12,400/)
  })

  it('records a verified zero without inventing a reward for it', () => {
    const { container } = renderTable([clip({ valid_views: 0 })])
    expect(screen.getByText(/verified at 0 views/i)).toBeInTheDocument()
    expect(container.textContent).not.toMatch(/₹0\.00/)
  })
})
