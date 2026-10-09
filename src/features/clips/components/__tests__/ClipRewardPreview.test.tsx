import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { ClipRewardPreview } from '../ClipRewardPreview'
import { CLIP_REWARD_PREVIEW_LABEL } from '../../lib/rewardPreview'
import type { ClipMyClipRow } from '../../lib/types'

function clip(overrides: Partial<ClipMyClipRow> = {}): ClipMyClipRow {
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
    reviewer_id: null,
    review_started_at: null,
    reviewed_by: null,
    submitted_at: '2026-10-01T10:00:00Z',
    rejection_reason: null,
    lapse_reason: null,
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

/**
 * The load-bearing assertions here are the negative ones. A reward preview that
 * renders a bare number is a money claim PayPage cannot back until Phase 7, so
 * the label's presence is asserted rather than trusted.
 */
describe('ClipRewardPreview', () => {
  it('shows "pending review" and no figure when views have not been counted', () => {
    render(<ClipRewardPreview clip={clip({ valid_views: null })} />)
    expect(screen.getByText('pending review')).toBeInTheDocument()
    expect(screen.queryByText(CLIP_REWARD_PREVIEW_LABEL)).not.toBeInTheDocument()
  })

  it('says a recorded zero is a verified zero, not a missing count', () => {
    // Phase 6 lets an admin record 0 - "I watched it, it has no views". That is
    // a fact, and calling it "not counted yet" would deny a number someone did
    // enter.
    render(<ClipRewardPreview clip={clip({ valid_views: 0 })} />)
    expect(screen.getByText('pending review')).toBeInTheDocument()
    expect(screen.getByText('verified at 0 views')).toBeInTheDocument()
  })

  it('labels a computed figure as a preview, not as credited', () => {
    // No cap, so 12000 views price at 600 and exercise the plain preview label
    // rather than the capped variant.
    render(
      <ClipRewardPreview clip={clip({ valid_views: 12_000, max_reward_per_submission: null })} />,
    )
    expect(screen.getByText(CLIP_REWARD_PREVIEW_LABEL)).toBeInTheDocument()
    expect(screen.getByText(/600/)).toBeInTheDocument()
  })

  it('caps a figure above the cap and says so', () => {
    render(<ClipRewardPreview clip={clip({ valid_views: 1_000_000 })} />)
    expect(screen.getByText(/500/)).toBeInTheDocument()
    expect(screen.getByText(/cap applied/)).toBeInTheDocument()
  })

  it('warns when the figure is under the campaign minimum', () => {
    render(<ClipRewardPreview clip={clip({ valid_views: 100 })} />)
    expect(screen.getByText(/under this campaign's .* minimum/)).toBeInTheDocument()
  })

  it('drops the preview language entirely once a real reward exists', () => {
    render(<ClipRewardPreview clip={clip({ valid_views: 12_000, reward_amount: 600 })} />)
    expect(screen.queryByText(CLIP_REWARD_PREVIEW_LABEL)).not.toBeInTheDocument()
    expect(screen.getByText('credited')).toBeInTheDocument()
  })

  it('notes the cap on a real reward too', () => {
    render(
      <ClipRewardPreview clip={clip({ valid_views: 1_000_000, reward_amount: 500, reward_capped: true })} />,
    )
    expect(screen.getByText('credited — cap applied')).toBeInTheDocument()
  })
})
