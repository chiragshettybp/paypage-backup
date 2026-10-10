import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import type {
  AdminClipCampaign,
  AdminClipCampaignBudget,
  AdminClipCampaignDetail,
  AdminClipClosePreview,
  AdminClipCloseSuccess,
  AdminClipRow,
} from '../../lib/types'
import type { AdminClipQueuePage } from '../../lib/api'
import type { AdminClipQueueStats } from '../../lib/types'

/**
 * The full-page admin campaign route. The page owns every campaign action
 * (lifecycle, budget, edit form, participants, scoped queue), so these tests
 * pin what the page itself owns: the four data states (loading, error,
 * not-found, malformed id), the typed close confirmation, and that a queue
 * row opens the submission route.
 */
const h = vi.hoisted(() => ({
  state: {
    detail: null as AdminClipCampaignDetail | null,
    isLoading: false,
    isError: false,
    queue: null as AdminClipQueuePage | null,
    queueLoading: false,
    closeResult: undefined as AdminClipCloseSuccess | undefined,
    closeRuns: [] as Array<{ campaignId: string }>,
    campaignQueryIds: [] as string[],
  },
}))

vi.mock('../hooks/useAdminClipCampaigns', () => ({
  useAdminClipCampaign: (id: string) => {
    h.state.campaignQueryIds.push(id)
    return {
      data: h.state.detail,
      isLoading: h.state.isLoading,
      isError: h.state.isError,
      error: h.state.isError ? new Error('Could not read the campaign.') : null,
      isFetching: false,
      refetch: vi.fn(),
    }
  },
  useAdminClipCampaignReport: () => ({
    data: null,
    isLoading: false,
    isError: false,
    error: null,
    isFetching: false,
    refetch: vi.fn(),
  }),
  useCreateClipCampaign: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useUpdateClipCampaign: () => ({ run: vi.fn(), isPending: false }),
  usePublishClipCampaign: () => ({ run: vi.fn(), isPending: false }),
  usePauseClipCampaign: () => ({ run: vi.fn(), isPending: false }),
  useDeleteClipCampaign: () => ({ run: vi.fn(), isPending: false }),
  useRotateClipCode: () => ({ run: vi.fn(), pendingId: null, isPending: false }),
  useRemoveClipParticipant: () => ({ run: vi.fn(), pendingId: null, isPending: false }),
  useCloseClipCampaign: () => ({
    run: (input: { campaignId: string }, onResult?: (result?: AdminClipCloseSuccess) => void) => {
      h.state.closeRuns.push(input)
      onResult?.(h.state.closeResult)
    },
    isPending: false,
  }),
}))

vi.mock('../hooks/useAdminClipQueue', () => ({
  useAdminClipQueue: () => ({
    data: h.state.queue ?? { rows: [], stats: null, total: 0 },
    isLoading: h.state.queueLoading,
    isError: false,
    isFetching: false,
    refetch: vi.fn(),
  }),
}))

vi.mock('../../../../hooks/useAuth', () => ({
  useAuth: () => ({ user: { id: 'admin-1' } }),
}))

import { ClipCampaignDetailPage } from './ClipCampaignDetailPage'

const CAMPAIGN_ID = '22222222-2222-4222-8222-222222222222'

function campaign(overrides: Partial<AdminClipCampaign> = {}): AdminClipCampaign {
  return {
    id: CAMPAIGN_ID,
    title: 'Diwali Reels',
    banner_url: null,
    description: 'Make a reel for the Diwali drop.',
    instructions: 'Keep the code in the caption.',
    drive_url: 'https://drive.google.com/drive/folders/abc',
    platforms: ['instagram'],
    status: 'published',
    budget_total: 10000,
    budget_committed: 600,
    budget_remaining: 9400,
    payout_per_1k_views: 50,
    rate_locked_at: '2026-10-02T00:00:00Z',
    min_reward_threshold: 100,
    max_reward_per_submission: null,
    participant_limit: null,
    max_clips_per_creator: 3,
    starts_at: '2026-10-01T00:00:00Z',
    ends_at: null,
    published_at: '2026-10-01T00:00:00Z',
    closed_at: null,
    created_by: 'admin-1',
    created_at: '2026-10-01T00:00:00Z',
    updated_at: '2026-10-07T00:00:00Z',
    participant_count: 5,
    clip_count: 7,
    pending_review_count: 2,
    ...overrides,
  }
}

const budget: AdminClipCampaignBudget = {
  total: 10000,
  committed: 600,
  remaining: 9400,
  payout_per_1k_views: 50,
  rate_locked_at: '2026-10-02T00:00:00Z',
  min_reward_threshold: 100,
  max_reward_per_submission: null,
}

const preview: AdminClipClosePreview = {
  participants: 5,
  stopped_participants: 1,
  approved_clips: 2,
  rejected_clips: 1,
  lapsed_will_lapse: 2,
  locked_count: 3,
  locked_amount: 600,
  budget_outstanding: 9400,
}

const closeResult: AdminClipCloseSuccess = {
  ok: true,
  unchanged: false,
  status: 'closed',
  campaign_id: CAMPAIGN_ID,
  closed_at: '2026-10-08T12:00:00Z',
  lapsed_clips: 2,
  participants: 5,
  stopped_participants: 1,
  completed_participants: 4,
  approved_clips: 2,
  rejected_clips: 1,
  unlocked_count: 3,
  unlocked_amount: 600,
  reward_totals: 600,
  views_total: 24000,
  rewarded_clips_count: 2,
  budget_total: 10000,
  budget_committed: 600,
  budget_outstanding: 9400,
}

const stats: AdminClipQueueStats = {
  pending: 1,
  in_review: 0,
  approved: 0,
  rejected: 0,
  budget_total: 10000,
  budget_committed: 600,
}

function queueRow(overrides: Partial<AdminClipRow> = {}): AdminClipRow {
  return {
    id: '33333333-3333-4333-8333-333333333333',
    campaign_id: CAMPAIGN_ID,
    campaign_title: 'Diwali Reels',
    participation_id: '44444444-4444-4444-8444-444444444444',
    creator_id: '55555555-5555-4555-8555-555555555555',
    creator_username: 'clipcreatora',
    creator_name: 'Creator A',
    platform: 'instagram',
    url: 'https://instagram.com/reel/AbC123Xyz',
    canonical_url: 'https://instagram.com/reel/AbC123Xyz',
    status: 'pending',
    valid_views: null,
    reward_amount: null,
    clip_code_snapshot: '482913',
    submitted_at: '2026-10-01T10:00:00Z',
    reviewer_id: null,
    reviewer_username: null,
    reviewer_name: null,
    review_started_at: null,
    reviewed_by: null,
    reviewed_at: null,
    rejection_reason: null,
    checklist: null,
    checklist_outcome: null,
    created_at: '2026-10-01T10:00:00Z',
    updated_at: '2026-10-01T10:00:00Z',
    ...overrides,
  }
}

function renderPage(id: string = CAMPAIGN_ID) {
  return render(
    <MemoryRouter initialEntries={[`/admin/clips/campaigns/${id}`]}>
      <Routes>
        <Route path="/admin/clips/campaigns/:id" element={<ClipCampaignDetailPage />} />
        <Route path="/admin/clips/submissions/:clipId" element={<p>submission page</p>} />
        <Route path="/admin" element={<p>admin clips list</p>} />
      </Routes>
    </MemoryRouter>,
  )
}

function detail(campaignRow: AdminClipCampaign, closePreview: AdminClipClosePreview | null = null) {
  return { campaign: campaignRow, participants: [], budget, close_preview: closePreview }
}

afterEach(() => {
  cleanup()
  h.state.detail = null
  h.state.isLoading = false
  h.state.isError = false
  h.state.queue = null
  h.state.queueLoading = false
  h.state.closeResult = undefined
  h.state.closeRuns = []
  h.state.campaignQueryIds = []
})

describe('ClipCampaignDetailPage', () => {
  it('renders the campaign, its budget block, participants and its scoped queue', () => {
    h.state.detail = detail(campaign())
    h.state.queue = { rows: [queueRow()], stats, total: 1 }

    renderPage()

    expect(screen.getByRole('heading', { level: 1, name: 'Diwali Reels' })).toBeInTheDocument()
    // Server figures, rendered by the shared budget block rather than summed here.
    expect(screen.getAllByText('₹10,000.00').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Rate frozen').length).toBeGreaterThan(0)
    expect(screen.getByRole('heading', { name: 'Participants' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Clips in this campaign' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Review clip from Diwali Reels' })).toBeInTheDocument()
  })

  it('opens a queue row on the submission route, not a drawer', () => {
    h.state.detail = detail(campaign())
    h.state.queue = { rows: [queueRow()], stats, total: 1 }

    renderPage()

    fireEvent.click(screen.getByRole('button', { name: 'Review clip from Diwali Reels' }))

    expect(screen.getByText('submission page')).toBeInTheDocument()
  })

  it('gates the close behind a typed CLOSE and shows the settled result panel', () => {
    h.state.detail = detail(campaign(), preview)
    renderPage()

    fireEvent.click(screen.getByRole('button', { name: 'Close campaign' }))
    const dialog = within(screen.getByText('Close "Diwali Reels"?').closest('[role="dialog"]') as HTMLElement)
    // The server's preview, not a client re-sum.
    expect(dialog.getByText(/4 active participations will be completed/)).toBeInTheDocument()
    expect(dialog.getByText(/2 undecided clips will be lapsed/)).toBeInTheDocument()

    const confirm = screen.getByRole('button', { name: 'Stop & close campaign' })
    expect(confirm).toBeDisabled()

    fireEvent.change(screen.getByLabelText('Type CLOSE to confirm'), { target: { value: 'CLOSE' } })
    expect(confirm).toBeEnabled()

    h.state.closeResult = closeResult
    fireEvent.click(confirm)

    expect(h.state.closeRuns).toEqual([{ campaignId: CAMPAIGN_ID }])
    expect(screen.getByText('Campaign closed')).toBeInTheDocument()
  })

  it('says so when the campaign no longer exists', () => {
    h.state.detail = null

    renderPage()

    expect(screen.getByText('That campaign no longer exists')).toBeInTheDocument()
    // Back affordance in the header and again in the empty state.
    expect(screen.getAllByRole('link', { name: 'Back to clipping campaigns' }).length).toBeGreaterThan(0)
  })

  it('treats a malformed id as a not-found without querying for it', () => {
    renderPage('not-a-uuid')

    expect(screen.getByText("That campaign link isn't valid")).toBeInTheDocument()
    // The hook is still called (rules of hooks) but disabled with an empty id.
    expect(h.state.campaignQueryIds).toEqual([''])
  })

  it('shows a retryable error when the campaign fetch fails', () => {
    h.state.isError = true

    renderPage()

    expect(screen.getByText("We couldn't load this campaign")).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Try again/ })).toBeInTheDocument()
  })

  it('holds a skeleton, not a heading, while the campaign loads', () => {
    h.state.isLoading = true
    const { container } = renderPage()

    expect(container.querySelector('.skeleton-crossfade')).not.toBeNull()
    expect(screen.queryByRole('heading', { level: 1 })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to clipping campaigns' })).toBeInTheDocument()
  })
})
