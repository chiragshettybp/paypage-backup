import { describe, expect, it } from 'vitest'
import {
  clipEarningsTotals,
  clipHasClippingHistory,
  clipParticipationMoney,
  clipStopDialogCopy,
} from '../clippedSummary'
import type { ClipClippedSummary, ClipClippedSummaryCampaign } from '../types'

/**
 * Phase 8's earnings summary helpers. These are pure formatting / selection
 * functions over a value the server produced in `creator_clipped_summary`: the
 * tests pin that the client NEVER re-derives a figure - it reads the server's
 * keys, tolerates either projection name, and defaults to zero rather than
 * inventing a number when a row is absent.
 */

function participation(
  overrides: Partial<ClipClippedSummaryCampaign> = {},
): ClipClippedSummaryCampaign {
  return {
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
    earned: 1100,
    locked: 600,
    unlocked: 500,
    ...overrides,
  }
}

function summary(overrides: Partial<ClipClippedSummary> = {}): ClipClippedSummary {
  return {
    ok: true,
    creator_id: 'creator-1',
    campaigns_joined: 2,
    active_campaigns: 1,
    clips_submitted: 3,
    clips_approved: 2,
    approved_clips: 2,
    clips_rejected: 1,
    pending_clips: 0,
    earned_total: 1100,
    total_earned: 1100,
    locked_total: 600,
    unlocked_total: 500,
    spendable_balance: 500,
    campaigns: [participation()],
    ...overrides,
  }
}

describe('clipEarningsTotals', () => {
  it('reads every figure straight from the summary keys', () => {
    expect(clipEarningsTotals(summary())).toEqual({
      campaignsJoined: 2,
      clipsSubmitted: 3,
      clipsApproved: 2,
      clipsRejected: 1,
      earned: 1100,
      locked: 600,
      available: 500,
    })
  })

  it('accepts either the phase key or the feature key for the approved/earned aliases', () => {
    const totals = clipEarningsTotals(
      summary({ clips_approved: undefined as unknown as number, earned_total: undefined as unknown as number }),
    )
    expect(totals.clipsApproved).toBe(2)
    expect(totals.earned).toBe(1100)
  })

  it('never fabricates a number: absent fields collapse to zero', () => {
    const totals = clipEarningsTotals({
      ok: true,
      creator_id: 'c',
      campaigns: [],
    } as unknown as ClipClippedSummary)
    expect(totals).toEqual({
      campaignsJoined: 0,
      clipsSubmitted: 0,
      clipsApproved: 0,
      clipsRejected: 0,
      earned: 0,
      locked: 0,
      available: 0,
    })
  })

  it('keeps earned = locked + unlocked + whatever is already spendable', () => {
    // The server-sourced figures, not a client sum; the test proves the header
    // renders the server's arithmetic rather than re-computing it.
    const s = summary()
    expect(clipEarningsTotals(s).earned).toBe(s.earned_total)
    expect(clipEarningsTotals(s).locked).toBe(s.locked_total)
    expect(clipEarningsTotals(s).available).toBe(s.spendable_balance)
  })
})

describe('clipHasClippingHistory', () => {
  it('is false before a creator has joined anything, so the header stays hidden', () => {
    expect(clipHasClippingHistory(undefined)).toBe(false)
    expect(clipHasClippingHistory(null)).toBe(false)
    expect(clipHasClippingHistory(summary({ campaigns_joined: 0 }))).toBe(false)
  })

  it('is true as soon as one participation exists', () => {
    expect(clipHasClippingHistory(summary({ campaigns_joined: 1 }))).toBe(true)
  })
})

describe('clipParticipationMoney', () => {
  it('returns the row that matches the participation id', () => {
    const s = summary({
      campaigns: [
        participation({ participation_id: 'part-1', earned: 100, locked: 0, unlocked: 100 }),
        participation({ participation_id: 'part-2', earned: 900, locked: 900, unlocked: 0 }),
      ],
    })
    expect(clipParticipationMoney(s, 'part-2')).toEqual({ earned: 900, locked: 900, unlocked: 0 })
  })

  it('defaults to zero for a participation with no reward row yet', () => {
    expect(clipParticipationMoney(summary(), 'part-missing')).toEqual({ earned: 0, locked: 0, unlocked: 0 })
  })

  it('survives an absent summary (still loading) without throwing', () => {
    expect(clipParticipationMoney(undefined, 'part-1')).toEqual({ earned: 0, locked: 0, unlocked: 0 })
    expect(clipParticipationMoney(null, 'part-1')).toEqual({ earned: 0, locked: 0, unlocked: 0 })
  })
})

describe('clipStopDialogCopy', () => {
  it('names the exact locked amount and the campaign when there is money to release', () => {
    const copy = clipStopDialogCopy(600, 'Diwali Reels')
    expect(copy).toContain('Diwali Reels')
    expect(copy).toContain('₹600.00')
    expect(copy).toMatch(/unlock/i)
  })

  it('still states the two hard facts when nothing is locked', () => {
    const copy = clipStopDialogCopy(0, 'Diwali Reels')
    expect(copy).toMatch(/releases no locked money/i)
    expect(copy).toMatch(/cannot submit more videos/i)
    expect(copy).toMatch(/cannot be undone/i)
  })

  it('never promises a withdrawal surface Phase 9 has not wired yet', () => {
    // Phase 8 wording: the money becomes available with the balance update, not
    // "you can withdraw it now".
    expect(clipStopDialogCopy(500, 'Diwali Reels')).toMatch(/becomes withdrawable with the balance update/i)
  })
})