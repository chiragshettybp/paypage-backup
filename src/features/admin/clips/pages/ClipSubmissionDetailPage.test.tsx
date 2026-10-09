import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { AdminClipApproveDryRun, AdminClipDetail, AdminClipReviewRow } from '../../lib/types'

/**
 * The full-page admin submission route. The review workspace itself is
 * `ClipReviewBody`, covered by its own body tests, so these tests pin
 * what the page owns: where the clip sits (campaign / creator / code links and
 * their hrefs), the tab switch into the history trail, and the four data
 * states (loading, error, not-found, malformed id).
 */
const h = vi.hoisted(() => ({
  state: {
    clip: null as AdminClipDetail | null,
    reviews: [] as AdminClipReviewRow[],
    isLoading: false,
    isError: false,
    clipIds: [] as Array<string | null>,
    brief: null as {
      description: string
      instructions: string
      drive_url: string
      platforms: Array<'instagram' | 'youtube' | 'tiktok'>
      payout_per_1k_views: number
      starts_at: string
      ends_at: string | null
    } | null,
  },
}))

vi.mock('../hooks/useAdminClipQueue', async () => {
  const React = await import('react')
  return {
    useAdminClip: (id: string | null) => {
      h.state.clipIds.push(id)
      return {
        data: h.state.clip ? { ok: true, clip: h.state.clip, reviews: h.state.reviews } : undefined,
        isLoading: h.state.isLoading,
        isError: h.state.isError,
        error: h.state.isError ? new Error('Could not read the clip.') : null,
        isFetching: false,
        refetch: vi.fn(),
      }
    },
    useClaimClip: () => ({ run: vi.fn(), isPending: false }),
    useReleaseClip: () => ({ run: vi.fn(), isPending: false }),
    useDeferClip: () => ({ run: vi.fn(), isPending: false }),
    useRejectClip: () => ({ run: vi.fn(), isPending: false }),
    useSetClipViews: () => ({ run: vi.fn(), reset: vi.fn(), error: null, isPending: false }),
    useApproveClip: () => {
      const [previewPending, setPreviewPending] = React.useState(false)
      const [dryRun, setDryRun] = React.useState<AdminClipApproveDryRun | null>(null)
      return {
        preview: vi.fn(() => {
          setPreviewPending(true)
          return Promise.resolve('ok').then((outcome) => {
            setPreviewPending(false)
            setDryRun(null)
            return outcome
          })
        }),
        run: vi.fn(() => Promise.resolve('approved' as const)),
        reset: vi.fn(() => {
          setPreviewPending(false)
          setDryRun(null)
        }),
        error: null,
        dryRun,
        previewError: null,
        previewPending,
        isPending: false,
      }
    },
  }
})

vi.mock('../../../../hooks/useAuth', () => ({
  useAuth: () => ({ user: { id: 'admin-1' } }),
}))

// The campaign brief is a separate read so the review payload stays narrow;
// here it resolves from local state rather than the network.
vi.mock('../hooks/useAdminClipCampaigns', () => ({
  useAdminClipCampaign: () => ({
    data: h.state.brief ? { campaign: h.state.brief, participants: [], budget: null, close_preview: null } : null,
    isLoading: false,
    isError: false,
    isFetching: false,
    refetch: vi.fn(),
  }),
  useCreateClipCampaign: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useUpdateClipCampaign: () => ({ run: vi.fn(), isPending: false }),
  useRotateClipCode: () => ({ run: vi.fn(), pendingId: null, isPending: false }),
  useRemoveClipParticipant: () => ({ run: vi.fn(), pendingId: null, isPending: false }),
}))

import { ClipSubmissionDetailPage } from './ClipSubmissionDetailPage'

const CLIP_ID = '33333333-3333-4333-8333-333333333333'
const CAMPAIGN_ID = '22222222-2222-4222-8222-222222222222'
const CREATOR_ID = '55555555-5555-4555-8555-555555555555'

function clip(overrides: Partial<AdminClipDetail> = {}): AdminClipDetail {
  return {
    id: CLIP_ID,
    campaign_id: CAMPAIGN_ID,
    campaign_title: 'Diwali Reels',
    campaign_status: 'published',
    campaign_platforms: ['instagram'],
    campaign_payout_per_1k_views: 50,
    campaign_min_reward_threshold: 100,
    campaign_max_reward_per_submission: null,
    participation_id: '44444444-4444-4444-8444-444444444444',
    participation_status: 'active',
    current_clip_code: '482913',
    clip_code_snapshot: '482913',
    code_rotated_at: null,
    stopped_at: null,
    creator_id: CREATOR_ID,
    creator_username: 'clipcreatora',
    creator_name: 'Creator A',
    platform: 'instagram',
    url: 'https://instagram.com/reel/AbC123Xyz',
    canonical_url: 'https://instagram.com/reel/AbC123Xyz',
    status: 'pending',
    valid_views: 12000,
    reward_amount: null,
    rejection_reason: null,
    reviewer_id: 'admin-1',
    reviewer_username: 'adminone',
    reviewer_name: 'Admin One',
    review_started_at: '2026-10-06T09:00:00Z',
    reviewed_by: null,
    reviewed_at: null,
    checklist: null,
    checklist_outcome: 'passed',
    submitted_at: '2026-10-01T10:00:00Z',
    created_at: '2026-10-01T10:00:00Z',
    updated_at: '2026-10-01T10:00:00Z',
    ...overrides,
  }
}

function reviewRow(overrides: Partial<AdminClipReviewRow> = {}): AdminClipReviewRow {
  return {
    id: 'rev-1',
    action: 'approve',
    admin_id: 'admin-1',
    admin_username: 'adminone',
    admin_name: 'Admin One',
    valid_views_before: 12000,
    valid_views_after: 12000,
    reward_amount: 600,
    rejection_reason: null,
    note: null,
    created_at: '2026-10-06T09:05:00Z',
    ...overrides,
  }
}

function renderPage(id: string = CLIP_ID) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[`/admin/clips/submissions/${id}`]}>
        <Routes>
          <Route path="/admin/clips/submissions/:id" element={<ClipSubmissionDetailPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

afterEach(() => {
  cleanup()
  h.state.clip = null
  h.state.reviews = []
  h.state.isLoading = false
  h.state.isError = false
  h.state.clipIds = []
  h.state.brief = null
})

describe('ClipSubmissionDetailPage', () => {
  it('places the clip: campaign, creator and code links point at their full pages', () => {
    h.state.clip = clip()
    h.state.reviews = [reviewRow(), reviewRow({ id: 'rev-2', action: 'claim', reward_amount: null })]

    renderPage()

    expect(screen.getByRole('heading', { level: 1, name: 'Diwali Reels' })).toBeInTheDocument()
    expect(screen.getByText(/Submission from @clipcreatora on/)).toBeInTheDocument()

    expect(screen.getByRole('link', { name: `Back to Diwali Reels` })).toHaveAttribute(
      'href',
      `/admin/clips/campaigns/${CAMPAIGN_ID}`,
    )
    const infoCard = screen.getByText('Campaign').closest('dl') as HTMLElement
    expect(
      within(infoCard).getByRole('link', { name: 'Diwali Reels' }),
    ).toHaveAttribute('href', `/admin/clips/campaigns/${CAMPAIGN_ID}`)
    expect(within(infoCard).getByRole('link', { name: '@clipcreatora' })).toHaveAttribute(
      'href',
      `/admin/creators/${CREATOR_ID}`,
    )
    // The page's info card and the workspace's own submission section both name it.
    expect(screen.getAllByText('Code at submission').length).toBeGreaterThan(0)
    expect(screen.getByText("Creator's current code")).toBeInTheDocument()

    // The shared workspace, not a page-local copy of it.
    expect(screen.getByRole('heading', { name: 'Submission' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Decision' })).toBeInTheDocument()
  })

  it('shows the campaign brief the decision is judged against', () => {
    h.state.clip = clip()
    h.state.brief = {
      description: 'Make a reel for the Diwali drop.',
      instructions: 'Keep the code in the caption for the first three seconds.',
      drive_url: 'https://drive.google.com/drive/folders/abc',
      platforms: ['instagram'],
      payout_per_1k_views: 50,
      starts_at: '2026-10-01T00:00:00Z',
      ends_at: null,
    }

    renderPage()

    expect(screen.getByRole('heading', { name: 'Campaign brief' })).toBeInTheDocument()
    expect(screen.getByText('Make a reel for the Diwali drop.')).toBeInTheDocument()
    expect(screen.getByText('Keep the code in the caption for the first three seconds.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Open Drive folder' })).toHaveAttribute(
      'href',
      'https://drive.google.com/drive/folders/abc',
    )
  })

  it('hides the brief card when the campaign cannot be read', () => {
    h.state.clip = clip()
    h.state.brief = null

    renderPage()

    expect(screen.queryByRole('heading', { name: 'Campaign brief' })).not.toBeInTheDocument()
    // The campaign page link still covers the brief one click away.
    expect(screen.getByRole('link', { name: 'Back to Diwali Reels' })).toBeInTheDocument()
  })

  it('switches into the history trail and lists the entries there', () => {
    h.state.clip = clip()
    h.state.reviews = [reviewRow(), reviewRow({ id: 'rev-2', action: 'claim', reward_amount: null })]

    renderPage()

    expect(screen.getByRole('tab', { name: 'History (2)' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('tab', { name: 'History (2)' }))

    expect(screen.getAllByText('approve')).toHaveLength(1)
    expect(screen.getAllByText('claim')).toHaveLength(1)
    expect(screen.getAllByText('@adminone').length).toBeGreaterThan(0)
    expect(screen.queryByRole('heading', { name: 'Decision' })).not.toBeInTheDocument()
  })

  it('says so when the trail is empty rather than showing a bare list', () => {
    h.state.clip = clip()
    h.state.reviews = []

    renderPage()

    fireEvent.click(screen.getByRole('tab', { name: 'History (0)' }))

    expect(screen.getByText('No history yet')).toBeInTheDocument()
  })

  it('offers the list when the clip is gone', () => {
    h.state.clip = null

    renderPage()

    expect(screen.getByText('This clip is no longer available')).toBeInTheDocument()
    const links = screen.getAllByRole('link', { name: 'Back to clipping campaigns' })
    expect(links.length).toBeGreaterThan(0)
    expect(links.map((link) => link.getAttribute('href'))).toContain('/admin?view=clips')
  })

  it('treats a malformed id as invalid without querying for it', () => {
    renderPage('not-a-uuid')

    expect(screen.getByText("That submission link isn't valid")).toBeInTheDocument()
    expect(h.state.clipIds).toEqual([null])
  })

  it('shows a retryable error when the fetch fails', () => {
    h.state.isError = true

    renderPage()

    expect(screen.getByText("We couldn't load this clip")).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Try again/ })).toBeInTheDocument()
  })

  it('holds a skeleton, not the workspace, while the clip loads', () => {
    h.state.isLoading = true
    const { container } = renderPage()

    expect(container.querySelector('.skeleton-crossfade')).not.toBeNull()
    expect(screen.queryByRole('heading', { level: 1 })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to clipping campaigns' })).toBeInTheDocument()
  })
})
