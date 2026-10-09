import { describe, expect, it, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

const submitClip = vi.hoisted(() => vi.fn())

vi.mock('../../lib/api', () => ({
  submitClip,
  fetchMyClips: vi.fn().mockResolvedValue([]),
  fetchClipHistory: vi.fn().mockResolvedValue({ ok: true, clip: null, reviews: [] }),
}))

vi.mock('../../../../hooks/useAuth', () => ({
  useAuth: () => ({ user: { id: 'creator-1' } }),
}))

import { ClipSubmitForm } from '../ClipSubmitForm'
import type { ClipMyCampaignRow } from '../../lib/types'

function participation(overrides: Partial<ClipMyCampaignRow> = {}): ClipMyCampaignRow {
  return {
    participation_id: 'part-1',
    campaign_id: 'camp-1',
    clip_code: '482913',
participation_status: 'active' as const,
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

function renderForm(row: ClipMyCampaignRow) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  return render(
    <QueryClientProvider client={client}>
      <ClipSubmitForm participation={row} />
    </QueryClientProvider>,
  )
}

const submitButton = () => screen.getByRole('button', { name: /submit for review/i })
const urlField = () => screen.getByLabelText(/video link/i) as HTMLInputElement

/**
 * react-aria's press handling does not always fire from a bare click in happy-dom,
 * so the form's own onSubmit is driven directly for the mutation assertions. The
 * button's disabled state - which is the actual double-submit lock - is asserted
 * through the accessible name and disabled property.
 */
const submitForm = () => fireEvent.submit(document.querySelector('form')!)

/**
 * Selects a platform through the hidden native select that react-aria renders
 * for form autofill. Driving it calls the Select's own onSelectionChange, so the
 * component under test goes through its real state transition - this is not a
 * back door into the state, it is the same path a browser autofill takes.
 */
function choosePlatform(value: string) {
  const native = document.querySelector('select') as HTMLSelectElement
  fireEvent.change(native, { target: { value } })
}

beforeEach(() => {
  submitClip.mockReset()
})

/**
 * The form refuses bad input BEFORE the round trip, and then surfaces the
 * server's sentence when the server disagrees anyway. Both halves matter: without
 * the first the RPC is the only validator, and without the second a race (the
 * creator hit the cap in another tab) is a silent failure.
 */
describe('ClipSubmitForm', () => {
  it('keeps submit disabled until a platform is chosen', () => {
    renderForm(participation())
    expect(submitButton()).toBeDisabled()
  })

  it('shows the creator their own code, because the code is the whole obligation', () => {
    renderForm(participation())
    expect(screen.getByText('482913')).toBeInTheDocument()
    expect(screen.getByText(/must be visible in the caption or description/i)).toBeInTheDocument()
  })

  it('says a platform is needed before it will show a link format', () => {
    renderForm(participation({ platforms: ['tiktok'] }))
    // The format hint is withheld until a platform is chosen, because a tiktok
    // example beside an Instagram campaign is the confusion docs §9 warns about.
    expect(screen.getByText(/choose a platform first/i)).toBeInTheDocument()
  })

  it('offers only the campaign target platforms in the select', () => {
    renderForm(participation({ platforms: ['tiktok'] }))
    // HeroUI renders a hidden native select for form autofill; its options are the
    // real list, so this asserts the campaign's platform set reached the DOM.
    const native = document.querySelector('select') as HTMLSelectElement
    const values = Array.from(native.options).map((o) => o.value)
    expect(values).toEqual(['', 'tiktok'])
    expect(values).not.toContain('instagram')
  })

  it('tells the creator the per-campaign clip limit, pluralised', () => {
    renderForm(participation({ max_clips_per_creator: 1 }))
    expect(screen.getByText(/allows 1 clip per creator/i)).toBeInTheDocument()

    renderForm(participation({ max_clips_per_creator: 3 }))
    expect(screen.getByText(/allows 3 clips per creator/i)).toBeInTheDocument()
  })

  it('omits the clip limit line when the campaign sets none', () => {
    renderForm(participation({ max_clips_per_creator: null }))
    expect(screen.queryByText(/per creator/i)).not.toBeInTheDocument()
  })

  it('has no note field at all, because the server would discard a note', () => {
    renderForm(participation())
    expect(screen.queryByLabelText(/note/i)).not.toBeInTheDocument()
  })

  it('refuses a plain youtube video, which is not a Short', () => {
    renderForm(participation({ platforms: ['youtube'] }))
    choosePlatform('youtube')
    fireEvent.change(urlField(), { target: { value: 'https://youtube.com/watch?v=dQw4w9WgXcQ' } })
    submitForm()
    expect(submitClip).not.toHaveBeenCalled()
  })

  it('refuses an http link and a lookalike host before any round trip', () => {
    renderForm(participation())
    choosePlatform('instagram')
    fireEvent.change(urlField(), { target: { value: 'http://instagram.com/reel/AbC123Xyz' } })
    submitForm()
    expect(submitClip).not.toHaveBeenCalled()

    fireEvent.change(urlField(), { target: { value: 'https://instagram.com.evil.test/reel/AbC123Xyz' } })
    submitForm()
    expect(submitClip).not.toHaveBeenCalled()
  })

  it('sends the participation id, never a campaign id the client chose', async () => {
    submitClip.mockResolvedValue({
      ok: true,
      clip_id: 'c1',
      status: 'pending',
      submitted_at: '2026-10-01T10:00:00Z',
      code_snapshot: '482913',
    })
    renderForm(participation({ platforms: ['instagram'] }))

    choosePlatform('instagram')
    fireEvent.change(urlField(), { target: { value: 'https://instagram.com/reel/AbC123Xyz' } })
    submitForm()

    await waitFor(() => expect(submitClip).toHaveBeenCalledTimes(1))
    expect(submitClip.mock.calls[0]?.[0]).toEqual({
      participationId: 'part-1',
      platform: 'instagram',
      url: 'https://instagram.com/reel/AbC123Xyz',
    })
  })

  it('never sends a note field, even as an extra key', async () => {
    submitClip.mockResolvedValue({
      ok: true,
      clip_id: 'c1',
      status: 'pending',
      submitted_at: '2026-10-01T10:00:00Z',
      code_snapshot: '482913',
    })
    renderForm(participation({ platforms: ['instagram'] }))

    choosePlatform('instagram')
    fireEvent.change(urlField(), { target: { value: 'https://instagram.com/reel/AbC123Xyz' } })
    submitForm()

    await waitFor(() => expect(submitClip).toHaveBeenCalledTimes(1))
    const call = submitClip.mock.calls[0]?.[0] as Record<string, unknown>
    expect(call).not.toHaveProperty('note')
  })

  it('keeps the link in the field after the server refuses, so one character can be fixed', async () => {
    submitClip.mockRejectedValue(Object.assign(new Error('duplicate_clip'), { code: 'duplicate_clip' }))
    renderForm(participation({ platforms: ['instagram'] }))

    choosePlatform('instagram')
    fireEvent.change(urlField(), { target: { value: 'https://instagram.com/reel/AbC123Xyz' } })
    submitForm()

    await waitFor(() => expect(submitClip).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(urlField()).toHaveValue('https://instagram.com/reel/AbC123Xyz'))
  })

  it('clears the field after a successful submission', async () => {
    submitClip.mockResolvedValue({
      ok: true,
      clip_id: 'c1',
      status: 'pending',
      submitted_at: '2026-10-01T10:00:00Z',
      code_snapshot: '482913',
    })
    renderForm(participation({ platforms: ['instagram'] }))

    choosePlatform('instagram')
    fireEvent.change(urlField(), { target: { value: 'https://instagram.com/reel/AbC123Xyz' } })
    submitForm()

    await waitFor(() => expect(submitClip).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(urlField()).toHaveValue(''))
  })
})
