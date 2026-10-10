import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { MyCampaignsTab } from '../MyCampaignsTab'
import { clipStopFieldError } from '../../lib/errors'
import type { ClipClippedSummary, ClipMyCampaignRow } from '../../lib/types'

/**
 * Phase 8's creator stop flow. The dialog makes three promises and this file
 * pins each one: the locked figure it names is the SERVER's per-participation
 * project (never a client sum), confirm is dead until the irreversible-action
 * box is ticked, and a field refusal (reason too long) keeps the dialog open
 * with the server's own sentence next to the field rather than closing it.
 */
const h = vi.hoisted(() => ({
  list: {} as unknown,
  summary: {} as unknown,
  stop: {} as {
    mutateAsync: (input: { participationId: string; reason?: string | null }) => Promise<unknown>
    isPending: boolean
    variables?: { participationId?: string } | null
  },
}))

vi.mock('../../hooks/useBrowseClipCampaigns', () => ({
  useMyClipCampaigns: () => h.list,
  useClippedSummary: () => h.summary,
  useStopClipCampaign: () => h.stop,
}))

function row(overrides: Partial<ClipMyCampaignRow> = {}): ClipMyCampaignRow {
  return {
    participation_id: 'part-1',
    campaign_id: 'camp-1',
    clip_code: '482913',
    participation_status: 'active',
    joined_at: '2026-10-01T10:00:00Z',
    stopped_at: null,
    stop_reason: null,
    code_rotated_at: null,
    title: 'Diwali Reels',
    banner_url: null,
    description: 'Make a reel for the Diwali drop.',
    instructions: 'Post a reel with your code.',
    drive_url: 'https://drive.google.com/drive/folders/x',
    platforms: ['instagram'],
    budget_total: 10000,
    budget_committed: 600,
    budget_remaining: 9400,
    payout_per_1k_views: 50,
    min_reward_threshold: 100,
    max_reward_per_submission: null,
    participant_limit: null,
    max_clips_per_creator: 3,
    starts_at: '2026-10-01T00:00:00Z',
    ends_at: null,
    campaign_status: 'published',
    published_at: '2026-10-01T00:00:00Z',
    closed_at: null,
    clip_count: 2,
    pending_clips: 0,
    under_review_clips: 0,
    deferred_clips: 0,
    approved_clips: 2,
    rejected_clips: 0,
    lapsed_clips: 0,
    ...overrides,
  }
}

function summary(locked: number): ClipClippedSummary {
  return {
    ok: true,
    creator_id: 'creator-1',
    campaigns_joined: 1,
    active_campaigns: 1,
    clips_submitted: 2,
    clips_approved: 2,
    approved_clips: 2,
    clips_rejected: 0,
    pending_clips: 0,
    earned_total: locked,
    total_earned: locked,
    locked_total: locked,
    unlocked_total: 0,
    spendable_balance: 0,
    campaigns: [
      {
        participation_id: 'part-1',
        campaign_id: 'camp-1',
        title: 'Diwali Reels',
        campaign_status: 'published',
        participation_status: 'active',
        payout_per_1k_views: 50,
        joined_at: '2026-10-01T10:00:00Z',
        stopped_at: null,
        clip_count: 2,
        pending_clips: 0,
        approved_clips: 2,
        rejected_clips: 0,
        lapsed_clips: 0,
        earned: locked,
        locked,
        unlocked: 0,
      },
    ],
  }
}

function renderTab(rows: ClipMyCampaignRow[], locked = 600) {
  h.list = { data: rows, isLoading: false, isError: false, isFetching: false, refetch: vi.fn() }
  h.summary = { data: summary(locked), isLoading: false, isError: false }
  h.stop = { mutateAsync: vi.fn(() => Promise.resolve()), isPending: false, variables: undefined }
  return render(
    <MemoryRouter>
      <MyCampaignsTab />
    </MemoryRouter>,
  )
}

afterEach(() => {
  cleanup()
  h.list = {}
  h.summary = {}
  h.stop = {
    mutateAsync: vi.fn(() => Promise.resolve()),
    isPending: false,
    variables: undefined,
  }
})

describe('MyCampaignsTab: stopping a campaign', () => {
  it('names the server-sourced locked amount and blocks confirm until acknowledged', async () => {
    renderTab([row()], 600)

    fireEvent.click(screen.getByRole('button', { name: 'Leave campaign' }))
    const dlg = within(screen.getByText('Leave this campaign?').closest('[role="dialog"]') as HTMLElement)
    expect(dlg.getByText(/₹600\.00/)).toBeInTheDocument()
    expect(dlg.getByText(/Diwali Reels/)).toBeInTheDocument()

    const confirm = within(screen.getByRole('dialog')).getByRole('button', { name: 'Leave campaign' })
    expect(confirm).toBeDisabled()

    fireEvent.click(screen.getByRole('checkbox'))
    expect(confirm).toBeEnabled()

    fireEvent.click(confirm)
    await waitFor(() => expect(h.stop.mutateAsync).toHaveBeenCalledTimes(1))
    expect(h.stop.mutateAsync).toHaveBeenCalledWith({ participationId: 'part-1', reason: null })
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('sends the typed reason, trimmed, and closes on success', async () => {
    h.list = { data: [row()], isLoading: false, isError: false, isFetching: false, refetch: vi.fn() }
    h.summary = { isLoading: false, isError: false, data: summary(0) }
    h.stop = { mutateAsync: vi.fn(() => Promise.resolve()), isPending: false, variables: {} }
    render(
      <MemoryRouter>
        <MyCampaignsTab />
      </MemoryRouter>,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Leave campaign' }))
    fireEvent.click(screen.getByRole('checkbox'))
    fireEvent.change(screen.getByPlaceholderText(/Why are you leaving?/), {
      target: { value: '  the brief changed  ' },
    })
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Leave campaign' }))

    await waitFor(() => expect(h.stop.mutateAsync).toHaveBeenCalledWith({
      participationId: 'part-1',
      reason: 'the brief changed',
    }))
  })

  it('keeps the dialog open with the server sentence when the reason is refused', async () => {
    h.list = { data: [row()], isLoading: false, isError: false, isFetching: false, refetch: vi.fn() }
    h.summary = { isLoading: false, isError: false, data: summary(600) }
    h.stop = {
      mutateAsync: vi.fn(() => Promise.reject(clipStopFieldError('Reason must be 500 characters or fewer.', 'reason'))),
      isPending: false,
      variables: undefined,
    }
    render(
      <MemoryRouter>
        <MyCampaignsTab />
      </MemoryRouter>,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Leave campaign' }))
    fireEvent.click(screen.getByRole('checkbox'))
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Leave campaign' }))

    expect(await screen.findByText('Reason must be 500 characters or fewer.')).toBeInTheDocument()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(screen.getByText('Leave this campaign?')).toBeInTheDocument()
  })

  it('closes the dialog when the stop fails for any other reason', async () => {
    h.list = { data: [row()], isLoading: false, isError: false, isFetching: false, refetch: vi.fn() }
    h.summary = { isLoading: false, isError: false, data: summary(600) }
    h.stop = {
      mutateAsync: vi.fn(() => Promise.reject(new Error('network down'))),
      isPending: false,
      variables: undefined,
    }
    render(
      <MemoryRouter>
        <MyCampaignsTab />
      </MemoryRouter>,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Leave campaign' }))
    fireEvent.click(screen.getByRole('checkbox'))
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Leave campaign' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('offers no Stop once the participation is stopped or the campaign is closed', () => {
    h.list = {
      data: [row({ participation_status: 'stopped' }), row({ participation_id: 'part-2', campaign_status: 'closed' })],
      isLoading: false,
      isError: false,
      isFetching: false,
      refetch: vi.fn(),
    }
    h.summary = { isLoading: false, isError: false, data: summary(0) }
    h.stop = { mutateAsync: vi.fn(), isPending: false, variables: undefined }
    render(
      <MemoryRouter>
        <MyCampaignsTab />
      </MemoryRouter>,
    )

    expect(screen.queryByRole('button', { name: 'Leave campaign' })).not.toBeInTheDocument()
  })
})
