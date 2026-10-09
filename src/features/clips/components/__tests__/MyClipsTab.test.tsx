import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'

const fetchMyClipCampaigns = vi.hoisted(() => vi.fn())
const fetchMyClips = vi.hoisted(() => vi.fn())

vi.mock('../../lib/api', () => ({
  fetchMyClipCampaigns,
  fetchMyClips,
  submitClip: vi.fn(),
  fetchClipHistory: vi.fn().mockResolvedValue({ ok: true, clip: null, reviews: [] }),
}))

vi.mock('../../../../hooks/useAuth', () => ({
  useAuth: () => ({ user: { id: 'creator-1' } }),
}))

import { MyClipsTab } from '../MyClipsTab'
import type { ClipMyCampaignRow, ClipMyClipRow } from '../../lib/types'

function participation(overrides: Partial<ClipMyCampaignRow> = {}): ClipMyCampaignRow {
  return {
    participation_id: 'part-1',
    campaign_id: 'camp-1',
    campaign_status: 'published',
    clip_code: '482913',
    participation_status: 'active',
    joined_at: '2026-10-01T10:00:00Z',
    stopped_at: null,
    stop_reason: null,
    code_rotated_at: null,
    title: 'Diwali Reels',
    banner_url: null,
    description: 'Post a reel',
    instructions: 'Post a reel with your code.',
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

function clipRow(overrides: Partial<ClipMyClipRow> = {}): ClipMyClipRow {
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
    submitted_at: '2026-10-01T10:00:00Z',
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
    reward_capped: false,
    reward_rate: null,
    reward_status: null,
    ...overrides,
  }
}

async function renderTab() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <MemoryRouter>
      <QueryClientProvider client={client}>
        <MyClipsTab />
      </QueryClientProvider>
    </MemoryRouter>,
  )
  // Both queries settle before assertions so the states under test are the ones
  // that were resolved, never a loading frame.
  await screen.findByRole('button', { name: /submit for review/i })
}

/**
 * The tab has to distinguish three situations that all begin with "nothing on
 * screen": no participation at all, a stopped participation, and a healthy
 * participation with no submissions. Collapsing any two of them into one
 * message is the failure mode these cover.
 */
describe('MyClipsTab', () => {
  beforeEach(() => {
    // Without this, call arguments from an earlier test satisfy the next
    // test's assertions and the filter tests stop proving anything.
    vi.clearAllMocks()
  })

  it('sends the creator to browse when they have joined nothing', async () => {
    fetchMyClipCampaigns.mockResolvedValue([])
    fetchMyClips.mockResolvedValue([])
    render(
      <MemoryRouter>
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
          <MyClipsTab />
        </QueryClientProvider>
      </MemoryRouter>,
    )

    expect(await screen.findByText(/no campaigns joined yet/i)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /submit for review/i })).not.toBeInTheDocument()
  })

  it('offers the form when the participation is active', async () => {
    fetchMyClipCampaigns.mockResolvedValue([participation()])
    fetchMyClips.mockResolvedValue([])
    await renderTab()
    expect(screen.getByRole('button', { name: /submit for review/i })).toBeInTheDocument()
  })

  it('hides the form entirely when the participation is stopped', async () => {
    // Not a disabled form: a stopped creator cannot submit anything, and a greyed
    // out control only invites "what am I doing wrong".
    fetchMyClipCampaigns.mockResolvedValue([participation({ participation_status: 'removed_by_admin' })])
    fetchMyClips.mockResolvedValue([])
    render(
      <MemoryRouter>
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
          <MyClipsTab />
        </QueryClientProvider>
      </MemoryRouter>,
    )

    expect(await screen.findByText(/your videos/i)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /submit for review/i })).not.toBeInTheDocument()
  })

  it('hides the form when the campaign is no longer published', async () => {
    // 'closed' is the terminal state a creator stops being able to submit into. The
    // constraint also allows 'deleted', but that is history, not a live surface.
    fetchMyClipCampaigns.mockResolvedValue([participation({ campaign_status: 'closed' })])
    fetchMyClips.mockResolvedValue([])
    render(
      <MemoryRouter>
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
          <MyClipsTab />
        </QueryClientProvider>
      </MemoryRouter>,
    )
    expect(await screen.findByText(/your videos/i)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /submit for review/i })).not.toBeInTheDocument()
  })

  it('lists an existing submission under the joined campaign', async () => {
    fetchMyClipCampaigns.mockResolvedValue([participation()])
    fetchMyClips.mockResolvedValue([clipRow()])
    await renderTab()
    // The campaign filter carries the same title, so the assertion is anchored on
    // the row that owns the video link rather than on the document.
    const row = screen.getByRole('link', { name: /view video/i }).closest('li')
    expect(row).not.toBeNull()
    expect(within(row!).getByText('Diwali Reels')).toBeInTheDocument()
  })

  it('offers a status filter covering exactly the six real statuses', async () => {
    fetchMyClipCampaigns.mockResolvedValue([participation()])
    fetchMyClips.mockResolvedValue([])
    await renderTab()

    // All statuses + one row per clips_status_check value.
    const native = Array.from(document.querySelectorAll('select'))
    const statusSelect = native.find((s) =>
      Array.from(s.options).some((o) => o.value === 'under_review'),
    ) as HTMLSelectElement

    const values = Array.from(statusSelect.options).map((o) => o.value)
    // The leading '' is react-aria's placeholder option in the hidden native select.
    expect(values).toEqual([
      '',
      'all',
      'pending',
      'under_review',
      'deferred',
      'approved',
      'rejected',
      'lapsed',
    ])
  })

  it('offers only the campaigns the creator has joined', async () => {
    fetchMyClipCampaigns.mockResolvedValue([
      participation(),
      participation({ participation_id: 'part-2', campaign_id: 'camp-2', title: 'Holi Shorts' }),
    ])
    fetchMyClips.mockResolvedValue([])
    await renderTab()

    const native = Array.from(document.querySelectorAll('select'))
    const campaignSelect = native.find((s) =>
      Array.from(s.options).some((o) => o.value === 'camp-2'),
    ) as HTMLSelectElement
    expect(campaignSelect).toBeTruthy()
    expect(Array.from(campaignSelect.options).map((o) => o.value)).toEqual(['', 'all', 'camp-1', 'camp-2'])
  })

  it('sends the chosen status to the RPC and clears it for "all"', async () => {
    fetchMyClipCampaigns.mockResolvedValue([participation()])
    fetchMyClips.mockResolvedValue([clipRow()])
    await renderTab()

    // A status not in the enum must never reach the RPC as a filter value.
    const statusSelect = Array.from(document.querySelectorAll('select')).find((s) =>
      Array.from(s.options).some((o) => o.value === 'under_review'),
    ) as HTMLSelectElement

    fireEvent.change(statusSelect, { target: { value: 'deferred' } })

    await vi.waitFor(() =>
      expect(fetchMyClips).toHaveBeenLastCalledWith({ campaignId: null, status: 'deferred' }),
    )

    fireEvent.change(statusSelect, { target: { value: 'all' } })

    // "All" has to clear the filter rather than send the literal string "all",
    // which the RPC's status enum would reject.
    await vi.waitFor(() =>
      expect(fetchMyClips).toHaveBeenLastCalledWith({ campaignId: null, status: null }),
    )
  })
})
