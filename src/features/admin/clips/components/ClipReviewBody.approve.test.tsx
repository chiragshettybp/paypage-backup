import { describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { AdminClipApproveDryRun, AdminClipDetail } from '../../lib/types'

/**
 * Phase 7's dialog, tested on the promises it makes before money moves: the
 * figure on screen is the SERVER's dry run and nothing else, the LOCKED
 * statement is present so nobody approves thinking the money is spendable,
 * confirm stays dead until the dry run says `would_succeed` AND all eight
 * approval checks are ticked, and a budget refusal arrives as the plan's exact
 * sentence with the clip left exactly as it was.
 *
 * Rendered through `ClipReviewBody` — the workspace the submission detail page
 * owns. The PIN prompt itself is the AdminPinProvider's, which the dry run goes
 * through before any figures exist — so "dry run succeeded" is the observable
 * stand-in for "PIN succeeded" here. The approve hook is mocked with real
 * pending → resolved state so the dialog's waiting state is reachable the same
 * way a slow server makes it reachable: by clicking Step 3 and waiting.
 */
const h = vi.hoisted(() => ({
  state: {
    dryRun: null as AdminClipApproveDryRun | null,
    holdPreview: false,
    previewOutcome: 'ok' as 'ok' | 'cancelled' | 'failed',
    runs: [] as Array<Record<string, unknown>>,
  },
}))

vi.mock('../hooks/useAdminClipQueue', async () => {
  const React = await import('react')
  return {
    useClaimClip: () => ({ run: vi.fn(), isPending: false }),
    useReleaseClip: () => ({ run: vi.fn(), isPending: false }),
    useDeferClip: () => ({ run: vi.fn(), isPending: false }),
    useRejectClip: () => ({ run: vi.fn(), isPending: false }),
    useSetClipViews: () => ({
      run: vi.fn(() => Promise.resolve('saved' as const)),
      reset: vi.fn(),
      error: null,
      isPending: false,
    }),
    useApproveClip: () => {
      const [previewPending, setPreviewPending] = React.useState(false)
      const [dryRun, setDryRun] = React.useState<AdminClipApproveDryRun | null>(null)
      return {
        preview: vi.fn(() => {
          setPreviewPending(true)
          if (h.state.holdPreview) return new Promise<'ok'>(() => {})
          return Promise.resolve(h.state.previewOutcome).then((outcome) => {
            setPreviewPending(false)
            setDryRun(h.state.dryRun)
            return outcome
          })
        }),
        run: vi.fn((vars: Record<string, unknown>) => {
          h.state.runs.push(vars)
          return Promise.resolve('approved' as const)
        }),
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
    // Views already recorded, as they always are by Step 3, and claimed by
    // this admin — otherwise no approve action would be on screen at all.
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

const successDryRun: AdminClipApproveDryRun = {
  ok: true,
  dry_run: true,
  would_succeed: true,
  blocked_reason: null,
  verification_ok: true,
  amount: 600,
  gross: 600,
  capped: false,
  budget_total: 1000,
  budget_committed: 0,
  budget_remaining: 1000,
  budget_remaining_after: 400,
}

function renderBody({
  dryRun = null,
  holdPreview = false,
}: { dryRun?: AdminClipApproveDryRun | null; holdPreview?: boolean } = {}) {
  h.state.dryRun = dryRun
  h.state.holdPreview = holdPreview
  h.state.previewOutcome = 'ok'
  h.state.runs = []

  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  render(
    <MemoryRouter>
      <QueryClientProvider client={client}>
        <ClipReviewBody clip={clip()} reviews={[]} tab="review" currentAdminId="admin-1" />
      </QueryClientProvider>
    </MemoryRouter>,
  )

  fireEvent.click(screen.getByRole('button', { name: 'Approve and credit this clip' }))
}

// The approve hook resolves its preview on a microtask; flush it inside act
// so the dialog's figure renders before the synchronous assertions below.
const flushPreview = () => act(async () => {})
const confirmButton = () => screen.getByRole('button', { name: 'Approve and credit' })
const approvalFieldset = () => screen.getByRole('group', { name: /Approval checklist/ })

function tickAllEight() {
  for (const checkbox of within(approvalFieldset()).getAllByRole('checkbox')) {
    fireEvent.click(checkbox)
  }
}

describe('ClipReviewBody: approving and crediting', () => {
  it('shows the server dry-run figure with the LOCKED statement, never a client-computed amount', async () => {
    renderBody({ dryRun: successDryRun })
    await flushPreview()

    // The figure and its budget consequence, both produced by the server.
    const credited = screen.getByText(/will be credited/)
    expect(within(credited).getByText('₹600.00')).toBeInTheDocument()
    expect(within(credited).getByText(/leaving ₹400.00 of campaign budget/)).toBeInTheDocument()

    // The sentence that stops an approver thinking the money is spendable.
    const dialog = within(credited.closest('[role="dialog"]') as HTMLElement)
    expect(dialog.getByText('LOCKED')).toBeInTheDocument()
    expect(dialog.getByText(/until they stop the campaign or you close it/i)).toBeInTheDocument()

    // The eight checks are on screen and start at zero.
    expect(screen.getByText(/0 of 8 ticked/)).toBeInTheDocument()
  })

  it('waits for the dry run before offering any confirm', async () => {
    renderBody({ holdPreview: true })
    await flushPreview()

    const confirm = screen.getByRole('button', { name: 'Approve and credit' })
    expect(confirm).toBeDisabled()
    expect(screen.getByText(/Checking the figures/i)).toBeInTheDocument()
  })

  it('a blocked dry run explains the gate next to the figures', async () => {
    renderBody({
      dryRun: {
        ok: true,
        dry_run: true,
        would_succeed: false,
        blocked_reason: 'verification_incomplete',
        verification_ok: false,
      },
    })

    await flushPreview()
    const confirm = screen.getByRole('button', { name: 'Approve and credit' })
    expect(confirm).toBeDisabled()
    expect(screen.getByText(/Tick all eight approval checks/i)).toBeInTheDocument()
  })

  it('needs all eight ticks on top of a successful dry run — the PIN alone is not enough', async () => {
    // The PIN has succeeded (figures exist) but the checks are still empty.
    renderBody({ dryRun: successDryRun })
    await flushPreview()
    expect(screen.getByText(/will be credited/)).toBeInTheDocument()
    expect(confirmButton()).toBeDisabled()
    expect(
      screen.getByText(/Confirm stays disabled until the required field above is filled in/i),
    ).toBeInTheDocument()

    // Eight ticks, no more and no fewer, and the button comes alive.
    expect(within(approvalFieldset()).getAllByRole('checkbox')).toHaveLength(8)
    tickAllEight()
    expect(screen.getByText(/8 of 8 ticked/)).toBeInTheDocument()
    expect(confirmButton()).toBeEnabled()

    fireEvent.click(confirmButton())
    expect(h.state.runs).toHaveLength(1)
    expect(h.state.runs[0]).toMatchObject({
      clipId: 'clip-1',
      verification: {
        url_opened: true,
        platform_correct: true,
        content_matches_brief: true,
        ownership_confirmed: true,
        code_present: true,
        code_matches: true,
        requirements_met: true,
        views_counted: true,
      },
    })
  })

  it('a budget refusal shows the specific copy and leaves the clip pending, untouched', async () => {
    renderBody({
      dryRun: {
        ok: true,
        dry_run: true,
        would_succeed: false,
        blocked_reason: 'budget_exceeded',
        verification_ok: true,
        amount: 500,
      },
    })

    await flushPreview()
    const confirm = screen.getByRole('button', { name: 'Approve and credit' })
    expect(
      screen.getByText(/This campaign's budget is fully committed\. No money was moved\./),
    ).toBeInTheDocument()
    expect(confirm).toBeDisabled()

    // Nothing ran, and the row is still the pending, claimed, approvable clip
    // it was before the attempt.
    expect(h.state.runs).toHaveLength(0)
    expect(screen.getByRole('button', { name: 'Approve and credit this clip' })).toBeInTheDocument()
    // The approved-clip block ("…paid out when the campaign unlocks it") never
    // appears: the clip is exactly where it started.
    expect(screen.queryByText(/paid out when the campaign unlocks it/i)).not.toBeInTheDocument()
    expect(screen.getByText('Pending review')).toBeInTheDocument()
  })
})
