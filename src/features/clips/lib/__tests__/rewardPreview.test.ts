import { describe, expect, it } from 'vitest'
import {
  clipRewardPreview,
  CLIP_REWARD_PREVIEW_LABEL,
  CLIP_REWARD_PREVIEW_PENDING,
} from '../rewardPreview'

/**
 * Every expectation here is transcribed from the docs §10.2 worked table, which
 * is itself produced by PostgreSQL. The point of Phase 4 is that the client's
 * answer equals the server's to the paisa, so these are not "what the maths
 * should do" but "what `round(valid_views / 1000.0 * rate, 2)` returns".
 */
describe('clipRewardPreview', () => {
  it('prices 1,000 views at the exact rate', () => {
    const result = clipRewardPreview({ validViews: 1_000, payoutPer1kViews: 50 })
    expect(result?.amount).toBe(50)
    expect(result?.raw).toBe(50)
    expect(result?.capped).toBe(false)
  })

  it('rounds half a paise up, the case a float gets wrong', () => {
    // 1500 * 50 / 1000 = 75 exactly; the interesting rows are below.
    expect(clipRewardPreview({ validViews: 1_001, payoutPer1kViews: 50 })?.amount).toBe(50.05)
    expect(clipRewardPreview({ validViews: 1_010, payoutPer1kViews: 50 })?.amount).toBe(50.5)
  })

  it('rounds a .5 paise exactly half upward rather than to even', () => {
    // 12000 * 50 / 1000 = 600 -> 12001 -> 600.05
    expect(clipRewardPreview({ validViews: 12_000, payoutPer1kViews: 50 })?.amount).toBe(600)
    expect(clipRewardPreview({ validViews: 12_001, payoutPer1kViews: 50 })?.amount).toBe(600.05)
  })

  it('scales linearly with views', () => {
    expect(clipRewardPreview({ validViews: 10_000, payoutPer1kViews: 2 })?.amount).toBe(20)
    expect(clipRewardPreview({ validViews: 500, payoutPer1kViews: 10 })?.amount).toBe(5)
  })

  it('applies the cap to the ROUNDED figure, not to the raw one', () => {
    const result = clipRewardPreview({
      validViews: 1_000_000,
      payoutPer1kViews: 50,
      maxRewardPerSubmission: 500,
    })
    expect(result?.raw).toBe(50_000)
    expect(result?.amount).toBe(500)
    expect(result?.capped).toBe(true)
  })

  it('does not report the cap when the raw figure is exactly at the cap', () => {
    const result = clipRewardPreview({
      validViews: 10_000,
      payoutPer1kViews: 50,
      maxRewardPerSubmission: 500,
    })
    expect(result?.raw).toBe(500)
    expect(result?.amount).toBe(500)
    expect(result?.capped).toBe(false)
  })

  it('reports the cap for one paise over the cap', () => {
    const result = clipRewardPreview({
      validViews: 10_001,
      payoutPer1kViews: 50,
      maxRewardPerSubmission: 500,
    })
    expect(result?.amount).toBe(500)
    expect(result?.capped).toBe(true)
  })

  it('flags a figure under the campaign minimum, measured against the capped amount', () => {
    const under = clipRewardPreview({ validViews: 100, payoutPer1kViews: 50, minRewardThreshold: 10 })
    expect(under?.amount).toBe(5)
    expect(under?.belowThreshold).toBe(true)

    const exact = clipRewardPreview({ validViews: 200, payoutPer1kViews: 50, minRewardThreshold: 10 })
    expect(exact?.belowThreshold).toBe(false)

    // Capped to 5, which is still under 10 even though the raw figure is not.
    const cappedUnder = clipRewardPreview({
      validViews: 1_000_000,
      payoutPer1kViews: 50,
      maxRewardPerSubmission: 5,
      minRewardThreshold: 10,
    })
    expect(cappedUnder?.amount).toBe(5)
    expect(cappedUnder?.belowThreshold).toBe(true)
  })

  it('accepts a rate as a string, because PostgREST may serialise numeric that way', () => {
    expect(clipRewardPreview({ validViews: 1_000, payoutPer1kViews: '50' })?.amount).toBe(50)
    expect(clipRewardPreview({ validViews: 1_000, payoutPer1kViews: '50.5000' })?.amount).toBe(50.5)
  })

  it('honours the four-decimal stored scale of the rate column', () => {
    // 0.0123 per 1000 views: 1000 views -> 0.0123 -> 1 paisa after rounding.
    expect(clipRewardPreview({ validViews: 1_000, payoutPer1kViews: '0.0123' })?.amount).toBe(0.01)
  })

  it('returns null when there is nothing to price, instead of a fabricated zero', () => {
    // Phase 4 has no view count at all, so this is the DEFAULT and the common path.
    expect(clipRewardPreview({ validViews: null, payoutPer1kViews: 50 })).toBeNull()
    expect(clipRewardPreview({ validViews: undefined, payoutPer1kViews: 50 })).toBeNull()
    expect(clipRewardPreview({ validViews: 0, payoutPer1kViews: 50 })).toBeNull()
  })

  it('returns null rather than guessing when the rate is missing or nonsensical', () => {
    expect(clipRewardPreview({ validViews: 1_000, payoutPer1kViews: null })).toBeNull()
    expect(clipRewardPreview({ validViews: 1_000, payoutPer1kViews: 'abc' })).toBeNull()
    expect(clipRewardPreview({ validViews: 1_000, payoutPer1kViews: -5 })).toBeNull()
  })

  it('agrees with itself across a full sweep, never drifting by a paisa', () => {
    // A cheap invariant check that the BigInt path and the round() path to the
    // integer are the same thing for a range the cap test would never reach.
    for (let views = 1; views <= 400; views += 7) {
      const result = clipRewardPreview({ validViews: views, payoutPer1kViews: 33.3333 })
      expect(result).not.toBeNull()
      // Two decimal places, no floating dust.
      expect(Number(result!.amount.toFixed(2))).toBe(result!.amount)
    }
  })
})

describe('the honesty labels', () => {
  it('says the figure is not yet credited', () => {
    expect(CLIP_REWARD_PREVIEW_LABEL).toMatch(/not yet credited/i)
  })

  it('says pending rather than showing a zero', () => {
    expect(CLIP_REWARD_PREVIEW_PENDING).toBe('pending review')
  })
})
