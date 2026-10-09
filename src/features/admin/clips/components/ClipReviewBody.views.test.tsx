import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { CLIP_REWARD_PREVIEW_LABEL } from '../../../clips/lib/rewardPreview'
import type { AdminClipDetail } from '../../lib/types'

/**
 * Phase 6's dialog, tested on the three promises it makes before anything is
 * written: the figure it shows is a PREVIEW and is labelled as one, confirm
 * stays dead until both required fields hold something the server would accept,
 * and a server refusal arrives as a sentence next to the fields rather than as
 * a toast that scrolls away.
 *
 * Rendered through `ClipReviewBody` — the workspace the submission detail page
 * owns — with only the query and the writes replaced.
 */
const h = vi.hoisted(() => ({
  state: {
    error: null as Error | null,
    isPending: false,
    runs: [] as Array<Record<string, unknown>>,
  },
}))

vi.mock('../hooks/useAdminClipQueue', () => ({
  useClaimClip: () => ({ run: vi.fn(), isPending: false }),
  useReleaseClip: () => ({ run: vi.fn(), isPending: false }),
  useDeferClip: () => ({ run: vi.fn(), isPending: false }),
  useRejectClip: () => ({ run: vi.fn(), isPending: false }),
  useSetClipViews: () => ({
    run: (vars: Record<string, unknown>) => {
      h.state.runs.push(vars)
      return Promise.resolve('saved' as const)
    },
    reset: vi.fn(),
    error: h.state.error,
    isPending: h.state.isPending,
  }),
  // Phase 7's approve hook is mocked as a no-op: these tests are about the
  // views dialog, and the approve surface it renders is covered by
  // ClipReviewBody.approve.test.tsx.
  useApproveClip: () => ({
    preview: vi.fn(() => Promise.resolve('ok' as const)),
    run: vi.fn(() => Promise.resolve('approved' as const)),
    reset: vi.fn(),
    error: null,
    dryRun: null,
    previewError: null,
    previewPending: false,
    isPending: false,
  }),
}))

import { ClipReviewBody } from './ClipReviewBody'

function clip(overrides: Partial<AdminClipDetail> = {}): AdminClipDetail {
  return {
    id: 'clip-1',
    campaign_id: 'camp-1',
    campaign_title: 'Diwali Reels',
    campaign_status: 'published',
    campaign_platforms: ['instagram'],
    campaign_payout_per_1k_views: 50,
    campaign_min_reward_threshold: 100,
    campaign_max_reward_per_submission: null,
    participation_id: 'part-1',
    participation_status: 'active',
    current_clip_code: '482913',
    clip_code_snapshot: '482913',
    code_rotated_at: null,
    stopped_at: null,
    creator_id: 'creator-1',
    creator_username: 'clipcreatora',
    creator_name: 'Creator A',
    platform: 'instagram',
    url: 'https://instagram.com/reel/AbC123Xyz',
    canonical_url: 'https://instagram.com/reel/AbC123Xyz',
    status: 'pending',
    valid_views: null,
    reward_amount: null,
    rejection_reason: null,
    reviewer_id: null,
    reviewer_username: null,
    reviewer_name: null,
    review_started_at: null,
    reviewed_by: null,
    reviewed_at: null,
    checklist: null,
    // The gate is the SERVER's gate, so the fixture passes the checklist: the
    // dialog under test is the one an admin actually reaches.
    checklist_outcome: 'passed',
    submitted_at: '2026-10-01T10:00:00Z',
    created_at: '2026-10-01T10:00:00Z',
    updated_at: '2026-10-01T10:00:00Z',
    ...overrides,
  }
}

function renderBody(
  overrides: Partial<AdminClipDetail> = {},
  { error = null, openDialog = true }: { error?: Error | null; openDialog?: boolean } = {},
) {
  h.state.error = error
  h.state.isPending = false
  h.state.runs = []

  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  const utils = render(
    <MemoryRouter>
      <QueryClientProvider client={client}>
        <ClipReviewBody clip={clip(overrides)} reviews={[]} tab="review" currentAdminId="admin-1" />
      </QueryClientProvider>
    </MemoryRouter>,
  )

  if (openDialog) {
    fireEvent.click(screen.getByRole('button', { name: 'Record verified views' }))
  }
  return utils
}

const viewsField = () => screen.getByPlaceholderText('e.g. 12400')
const noteField = () => screen.getByPlaceholderText(/Creator studio insights, 12 October/)
const confirmButton = () => screen.getByRole('button', { name: 'Record views' })

describe('ClipReviewBody: recording verified views', () => {
  it('shows the figure as a labelled preview, and says plainly that nothing is paid', () => {
    renderBody()

    fireEvent.change(viewsField(), { target: { value: '12000' } })

    // 12,000 views at the campaign's 50 per 1k is 600, shown as a calculation.
    expect(screen.getByText(CLIP_REWARD_PREVIEW_LABEL)).toBeInTheDocument()
    expect(screen.getByText(/600/)).toBeInTheDocument()
    // The two sentences that stop a number on this screen being read as money.
    expect(screen.getAllByText(/No money moves here/i).length).toBeGreaterThan(0)
    expect(screen.getAllByText(/credited when the clip is approved/i).length).toBeGreaterThan(0)
  })

  it('keeps confirm disabled until both the figure and the source note are valid', () => {
    renderBody()

    expect(confirmButton()).toBeDisabled()
    // The dialog explains WHY rather than silently graying a button out.
    expect(
      screen.getByText(/confirm stays disabled until the required field above is filled in/i),
    ).toBeInTheDocument()

    fireEvent.change(viewsField(), { target: { value: '12000' } })
    expect(confirmButton()).toBeDisabled()

    fireEvent.change(noteField(), { target: { value: 'Creator studio insights, 12 October.' } })
    expect(confirmButton()).toBeEnabled()

    // A figure the server would refuse must not be submittable either.
    fireEvent.change(viewsField(), { target: { value: '1.5' } })
    expect(confirmButton()).toBeDisabled()
    expect(screen.getByText(/whole number of views/i)).toBeInTheDocument()
  })

  it('renders a server refusal as a sentence in the dialog, not as a toast', () => {
    renderBody(
      {},
      {
        error: new Error('Complete the checklist and pass it before recording verified views.'),
      },
    )

    expect(screen.getByText(/We couldn't record those views/i)).toBeInTheDocument()
    expect(
      screen.getByText(/Complete the checklist and pass it before recording verified views/i),
    ).toBeInTheDocument()
  })

  it('warns before submission that a non-passing checklist cannot carry positive views', () => {
    renderBody({ checklist_outcome: 'failed' })
    fireEvent.change(noteField(), { target: { value: 'Creator studio insights, 12 October.' } })

    fireEvent.change(viewsField(), { target: { value: '5000' } })
    expect(screen.getByText(/checklist has not passed yet/i)).toBeInTheDocument()

    // Zero is still recordable on that same clip - "I watched it, no views".
    fireEvent.change(viewsField(), { target: { value: '0' } })
    expect(screen.queryByText(/checklist has not passed yet/i)).not.toBeInTheDocument()
    expect(confirmButton()).toBeEnabled()
  })

  it('does not offer the step at all on a rejected clip', () => {
    renderBody({ status: 'rejected', rejection_reason: 'code_missing' }, { openDialog: false })

    expect(screen.queryByRole('button', { name: 'Record verified views' })).not.toBeInTheDocument()
    expect(screen.getByText(/view count can no longer be changed/i)).toBeInTheDocument()
  })

  it('tells the admin on an approved clip that saving recalculates the locked reward', () => {
    renderBody(
      { status: 'approved', valid_views: 12000, reward_amount: 600, reviewed_by: 'admin-1' },
      { openDialog: false },
    )

    // The section and the credited box both say the figure follows corrections.
    expect(screen.getByText(/recalculates this clip's locked reward/i)).toBeInTheDocument()
    expect(screen.queryByText(/No money moves here/i)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Record verified views' })).toBeInTheDocument()
  })
})
