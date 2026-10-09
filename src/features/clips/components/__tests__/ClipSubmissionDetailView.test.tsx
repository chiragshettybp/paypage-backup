import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'

const fetchMyClips = vi.hoisted(() => vi.fn())
const fetchClipHistory = vi.hoisted(() => vi.fn())

vi.mock('../../lib/api', () => ({
  fetchMyClips,
  fetchClipHistory,
  fetchMyClipCampaigns: vi.fn().mockResolvedValue([]),
  fetchClipCampaignsBrowse: vi.fn().mockResolvedValue([]),
  fetchClippedSummary: vi.fn().mockResolvedValue({ ok: true, campaigns: [] }),
  submitClip: vi.fn(),
}))

vi.mock('../../../../hooks/useAuth', () => ({
  useAuth: () => ({ user: { id: 'creator-1' } }),
}))

import { ClipSubmissionDetailView } from '../ClipSubmissionDetailView'
import type { ClipMyClipRow } from '../../lib/types'

const CLIP_ID = '99999999-8888-4777-8666-555555555555'
const CAMPAIGN_ID = '11111111-2222-4333-8444-555555555555'

function clipRow(overrides: Partial<ClipMyClipRow> = {}): ClipMyClipRow {
  return {
    id: CLIP_ID,
    participation_id: 'part-1',
    campaign_id: CAMPAIGN_ID,
    campaign_title: 'Diwali Reels',
    platform: 'instagram',
    url: 'https://instagram.com/reel/abc',
    canonical_url: 'https://instagram.com/reel/abc',
    status: 'pending',
    valid_views: null,
    clip_code_snapshot: '482913',
    submitted_at: '2026-10-02T10:00:00Z',
    rejection_reason: null,
    lapse_reason: null,
    reviewer_id: null,
    review_started_at: null,
    reviewed_by: null,
    is_claimed: false,
    reviewed_at: null,
    payout_per_1k_views: 50,
    max_reward_per_submission: 500,
    min_reward_threshold: 100,
    reward_amount: null,
    reward_capped: null,
    reward_rate: null,
    reward_status: null,
    ...overrides,
  }
}

function renderDetail(clipId = CLIP_ID) {
  const onBack = vi.fn()
  const utils = render(
    <MemoryRouter>
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <ClipSubmissionDetailView clipId={clipId} onBack={onBack} />
      </QueryClientProvider>
    </MemoryRouter>,
  )
  return { ...utils, onBack }
}

beforeEach(() => {
  fetchMyClips.mockResolvedValue([clipRow()])
  fetchClipHistory.mockResolvedValue({ ok: true, clip: clipRow(), reviews: [] })
})

describe('ClipSubmissionDetailView: states', () => {
  it('says the submission is not available when it is not in the creator list', async () => {
    fetchMyClips.mockResolvedValue([])
    renderDetail()

    expect(
      await screen.findByText("This submission isn't available", undefined, { timeout: 3000 }),
    ).toBeInTheDocument()
  })

  it('surfaces a list failure with a retry', async () => {
    fetchMyClips.mockRejectedValue(new Error('network down'))
    renderDetail()

    expect(await screen.findByText("We couldn't load this submission")).toBeInTheDocument()
    fetchMyClips.mockResolvedValue([clipRow()])
    fireEvent.click(screen.getByRole('button', { name: /try again/i }))
    expect(await screen.findByRole('heading', { name: 'Diwali Reels' })).toBeInTheDocument()
  })

  it('renders the skeleton, not an empty screen, while the list loads', () => {
    fetchMyClips.mockReturnValue(new Promise(() => {}))
    renderDetail()
    expect(screen.getByRole('button', { name: /back to clips/i })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Diwali Reels' })).not.toBeInTheDocument()
  })
})

describe('ClipSubmissionDetailView: content', () => {
  it('shows the status pill, the recorded code and the uncounted views plainly', async () => {
    renderDetail()

    expect(await screen.findByRole('heading', { name: 'Diwali Reels' })).toBeInTheDocument()
    expect(screen.getByText('Pending review')).toBeInTheDocument()
    expect(document.querySelector('[data-clip-code="482913"]')).toBeTruthy()
    expect(screen.getByText('Not counted yet')).toBeInTheDocument()
    expect(screen.getByText(/waiting for a reviewer/i)).toBeInTheDocument()
  })

  it('links back to the campaign detail screen', async () => {
    renderDetail()

    await screen.findByRole('heading', { name: 'Diwali Reels' })
    expect(screen.getByRole('link', { name: /view this campaign/i })).toHaveAttribute(
      'href',
      `/dashboard?view=clips&campaign=${CAMPAIGN_ID}`,
    )
  })

  it('links the video out and keeps the review trail mounted', async () => {
    renderDetail()

    await screen.findByRole('heading', { name: 'Diwali Reels' })
    expect(screen.getByRole('link', { name: /watch your video/i })).toHaveAttribute(
      'href',
      'https://instagram.com/reel/abc',
    )
    expect(screen.getByRole('heading', { name: /review history/i })).toBeInTheDocument()
  })

  it('shows the server-recorded views and the rejection sentence for a rejected clip', async () => {
    fetchMyClips.mockResolvedValue([
      clipRow({
        status: 'rejected',
        valid_views: 1_250,
        rejection_reason: 'code_missing',
        reviewed_at: '2026-10-04T10:00:00Z',
      }),
    ])
    fetchClipHistory.mockResolvedValue({ ok: true, clip: clipRow(), reviews: [] })
    renderDetail()

    await screen.findByRole('heading', { name: 'Diwali Reels' })
    expect(screen.getByText('Rejected')).toBeInTheDocument()
    expect(screen.getByText('1,250')).toBeInTheDocument()
    // The reason is mapped copy, never the raw enum code.
    expect(
      screen.getByText('Your code was not visible in the caption or description.'),
    ).toBeInTheDocument()
  })

  it('degrades to a retryable timeline when only the history call fails', async () => {
    fetchClipHistory.mockRejectedValue(new Error('network down'))
    renderDetail()

    // The clip facts are already known from the list, so the page still renders.
    expect(await screen.findByRole('heading', { name: 'Diwali Reels' })).toBeInTheDocument()
    expect(
      await screen.findByRole('button', { name: /try again/i }),
    ).toBeInTheDocument()
  })

  it('hands Back to the host so the list restores its tab and filters', async () => {
    const { onBack } = renderDetail()
    fireEvent.click(await screen.findByRole('button', { name: /back to clips/i }))
    expect(onBack).toHaveBeenCalledTimes(1)
  })
})
