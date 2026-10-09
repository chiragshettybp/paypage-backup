import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'

const fetchMyClipCampaigns = vi.hoisted(() => vi.fn())
const fetchClipCampaignsBrowse = vi.hoisted(() => vi.fn())
const fetchMyClips = vi.hoisted(() => vi.fn())
const fetchClippedSummary = vi.hoisted(() => vi.fn())

vi.mock('../../lib/api', () => ({
  fetchMyClipCampaigns,
  fetchClipCampaignsBrowse,
  fetchMyClips,
  fetchClippedSummary,
  fetchClipHistory: vi.fn().mockResolvedValue({ ok: true, clip: null, reviews: [] }),
  submitClip: vi.fn(),
}))

vi.mock('../../../../hooks/useAuth', () => ({
  useAuth: () => ({ user: { id: 'creator-1' } }),
}))

import { ClipCampaignDetailView } from '../ClipCampaignDetailView'
import type { ClipCampaignBrowseRow, ClipMyCampaignRow } from '../../lib/types'

const CAMPAIGN_ID = '11111111-2222-4333-8444-555555555555'

function participation(overrides: Partial<ClipMyCampaignRow> = {}): ClipMyCampaignRow {
  return {
    participation_id: 'part-1',
    campaign_id: CAMPAIGN_ID,
    clip_code: '482913',
    participation_status: 'active',
    joined_at: '2026-10-01T10:00:00Z',
    stopped_at: null,
    stop_reason: null,
    code_rotated_at: null,
    title: 'Diwali Reels',
    banner_url: null,
    description: 'Make a reel for the Diwali drop.',
    instructions: 'Post a reel with your code in the caption.',
    drive_url: 'https://drive.google.com/drive/folders/x',
    platforms: ['instagram'],
    budget_total: 100_000,
    budget_committed: 10_000,
    budget_remaining: 90_000,
    payout_per_1k_views: 50,
    min_reward_threshold: 100,
    max_reward_per_submission: 500,
    participant_limit: null,
    max_clips_per_creator: 2,
    starts_at: '2026-10-01T00:00:00Z',
    ends_at: '2026-12-31T00:00:00Z',
    campaign_status: 'published',
    published_at: '2026-10-01T00:00:00Z',
    closed_at: null,
    clip_count: 1,
    pending_clips: 1,
    under_review_clips: 0,
    deferred_clips: 0,
    approved_clips: 0,
    rejected_clips: 0,
    lapsed_clips: 0,
    ...overrides,
  }
}

function browseRow(overrides: Partial<ClipCampaignBrowseRow> = {}): ClipCampaignBrowseRow {
  return {
    id: CAMPAIGN_ID,
    title: 'Diwali Reels',
    banner_url: null,
    description: 'Make a reel for the Diwali drop.',
    instructions: 'Post a reel with your code in the caption.',
    drive_url: 'https://drive.google.com/drive/folders/x',
    platforms: ['instagram'],
    budget_total: 100_000,
    budget_remaining: 90_000,
    payout_per_1k_views: 50,
    min_reward_threshold: 100,
    max_reward_per_submission: 500,
    participant_limit: null,
    max_clips_per_creator: 2,
    starts_at: '2026-10-01T00:00:00Z',
    ends_at: '2026-12-31T00:00:00Z',
    published_at: '2026-10-01T00:00:00Z',
    participant_count: 7,
    can_join: true,
    reason_unavailable: null,
    ...overrides,
  }
}

function renderDetail(props: Partial<Parameters<typeof ClipCampaignDetailView>[0]> = {}) {
  const onBack = vi.fn()
  const onJoin = vi.fn()
  const utils = render(
    <MemoryRouter>
      <QueryClientProvider
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        <ClipCampaignDetailView
          campaignId={CAMPAIGN_ID}
          onBack={onBack}
          onJoin={onJoin}
          joiningId={null}
          {...props}
        />
      </QueryClientProvider>
    </MemoryRouter>,
  )
  return { ...utils, onBack, onJoin }
}

beforeEach(() => {
  fetchMyClipCampaigns.mockResolvedValue([])
  fetchClipCampaignsBrowse.mockResolvedValue([])
  fetchMyClips.mockResolvedValue([])
  fetchClippedSummary.mockResolvedValue({
    ok: true,
    creator_id: 'creator-1',
    campaigns: [],
    earned_total: 0,
    total_earned: 0,
    locked_total: 0,
    unlocked_total: 0,
    spendable_balance: 0,
  })
})

describe('ClipCampaignDetailView: states', () => {
  it('says the campaign is not available when neither list carries the id', async () => {
    renderDetail()
    expect(
      await screen.findByText("This campaign isn't available", undefined, {
        timeout: 3000,
      }),
    ).toBeInTheDocument()
  })

  it('surfaces a load failure with a retry that refetches', async () => {
    fetchMyClipCampaigns.mockRejectedValue(new Error('network down'))
    const { onBack } = renderDetail()

    expect(await screen.findByText("We couldn't load this campaign")).toBeInTheDocument()
    fetchMyClipCampaigns.mockResolvedValue([participation()])
    fireEvent.click(screen.getByRole('button', { name: /try again/i }))
    expect(await screen.findByRole('heading', { name: 'Diwali Reels' })).toBeInTheDocument()
    expect(onBack).not.toHaveBeenCalled()
  })

  it('renders nothing but the skeleton and back bar while the list is loading', () => {
    fetchMyClipCampaigns.mockReturnValue(new Promise(() => {}))
    renderDetail()
    expect(screen.getByRole('button', { name: /back to clips/i })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Diwali Reels' })).not.toBeInTheDocument()
  })
})

describe('ClipCampaignDetailView: not yet joined', () => {
  it('shows the brief, the requirements and a Join CTA driven by the browse row', async () => {
    fetchClipCampaignsBrowse.mockResolvedValue([browseRow()])
    const { onJoin } = renderDetail()

    expect(await screen.findByRole('heading', { name: 'Diwali Reels' })).toBeInTheDocument()
    expect(screen.getByText('Post a reel with your code in the caption.')).toBeInTheDocument()
    expect(screen.getByText(/pays per 1,000 verified views/i)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /campaign resources/i })).toHaveAttribute(
      'href',
      'https://drive.google.com/drive/folders/x',
    )

    const join = screen.getByRole('button', { name: /join campaign and get my code/i })
    expect(join).toBeEnabled()
    fireEvent.click(join)
    expect(onJoin).toHaveBeenCalledWith(expect.objectContaining({ id: CAMPAIGN_ID }))
  })

  it('spells out the server reason instead of a generic unavailable label', async () => {
    fetchClipCampaignsBrowse.mockResolvedValue([
      browseRow({ can_join: false, reason_unavailable: 'campaign_full' }),
    ])
    renderDetail()

    await screen.findByRole('heading', { name: 'Diwali Reels' })
    expect(screen.getByRole('button', { name: /join unavailable/i })).toBeDisabled()
    // Shown twice on purpose: once as the header pill, once under the button.
    expect(screen.getAllByText('Full').length).toBeGreaterThan(0)
  })
})

describe('ClipCampaignDetailView: joined', () => {
  it('renders the code, the submit form and the submissions list from the participation row', async () => {
    fetchMyClipCampaigns.mockResolvedValue([participation()])
    renderDetail()

    expect(await screen.findByRole('heading', { name: 'Diwali Reels' })).toBeInTheDocument()
    expect(document.querySelector('[data-clip-code="482913"]')).toBeTruthy()
    // The section heading and ClipSubmitForm's own heading share this phrase.
    expect(screen.getAllByRole('heading', { name: /submit a video/i }).length).toBeGreaterThan(0)
    expect(screen.getByRole('heading', { name: /your submissions/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /stop campaign/i })).toBeInTheDocument()
  })

  it('prefers the participation row when the campaign is also in the browse list', async () => {
    // A joined creator must see their code even if the browse projection also
    // carries the campaign; the participation is the primary source.
    fetchMyClipCampaigns.mockResolvedValue([participation()])
    fetchClipCampaignsBrowse.mockResolvedValue([browseRow()])
    renderDetail()

    await screen.findByRole('heading', { name: 'Diwali Reels' })
    expect(document.querySelector('[data-clip-code="482913"]')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /join campaign/i })).not.toBeInTheDocument()
  })

  it('keeps the brief readable for a paused campaign that left the browse list', async () => {
    fetchMyClipCampaigns.mockResolvedValue([
      participation({ campaign_status: 'paused' }),
    ])
    renderDetail()

    await screen.findByRole('heading', { name: 'Diwali Reels' })
    expect(screen.getByText('Post a reel with your code in the caption.')).toBeInTheDocument()
    expect(screen.getByText('Paused')).toBeInTheDocument()
    // No submit form without a published campaign, but the creator can still
    // stop their own participation — the same rule MyCampaignsTab applies.
    expect(screen.queryByRole('heading', { name: /submit a video/i })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /stop campaign/i })).toBeInTheDocument()
  })

  it('hides the stop button for an already stopped participation', async () => {
    fetchMyClipCampaigns.mockResolvedValue([
      participation({ participation_status: 'stopped', stopped_at: '2026-10-05T00:00:00Z' }),
    ])
    renderDetail()

    await screen.findByRole('heading', { name: 'Diwali Reels' })
    expect(screen.queryByRole('button', { name: /stop campaign/i })).not.toBeInTheDocument()
    expect(screen.getAllByText('Stopped').length).toBeGreaterThan(0)
  })
})

describe('ClipCampaignDetailView: navigation', () => {
  it('hands Back to the host so the list restores its tab and filters', async () => {
    fetchMyClipCampaigns.mockResolvedValue([participation()])
    const { onBack } = renderDetail()

    fireEvent.click(await screen.findByRole('button', { name: /back to clips/i }))
    await waitFor(() => expect(onBack).toHaveBeenCalledTimes(1))
  })

  it('links each submission row to the submission detail screen', async () => {
    const CLIP_ID = '99999999-8888-4777-8666-555555555555'
    fetchMyClipCampaigns.mockResolvedValue([participation()])
    fetchMyClips.mockResolvedValue([
      {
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
      },
    ])
    renderDetail()

    await screen.findByRole('heading', { name: 'Diwali Reels' })
    const link = await screen.findByRole('link', { name: /view details/i })
    expect(link).toHaveAttribute('href', `/dashboard?view=clips&clip=${CLIP_ID}`)
  })
})
