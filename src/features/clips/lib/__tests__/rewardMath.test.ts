import { describe, expect, it } from 'vitest'
import { clipRewardPreview } from '../rewardPreview'

/**
 * The full worked-example table from docs/clippingphase.md §12, fed the same
 * decimal-string inputs the SQL function receives (Postgres hands numeric
 * columns to PostgREST as strings), so the admin dialog, the creator preview
 * and the eventual ledger row are three views of one arithmetic.
 *
 * What this file proves client-side: the rounding agrees to the paisa, the cap
 * is compared against the raw gross, the threshold is compared against the
 * capped amount (never the raw one), an amount exactly equal to the threshold
 * pays, and zero views is not a "below threshold" case. What SQL proves, and
 * this deliberately does not re-implement: the server's final `amount` after
 * zeroing a below-threshold credit to ₹0.00 — the client shows the flagged
 * preview and never computes the payable amount as the source of truth.
 */
describe('rewardMath — §12 worked examples at ₹50.00 per 1,000 views', () => {
  const rate = '50.0000'

  it.each([
    // [views, expected rupees]
    [999, 49.95],
    [1000, 50],
    [1450, 72.5],
    [1999, 99.95],
    [2000, 100],
    [12000, 600],
    [12001, 600.05],
    [25400, 1270],
    [100000, 5000],
  ] as const)('%i views → ₹%s', (views, expected) => {
    const preview = clipRewardPreview({ validViews: views, payoutPer1kViews: rate })
    expect(preview?.amount).toBe(expected)
    expect(preview?.raw).toBe(expected)
    expect(preview?.capped).toBe(false)
    expect(preview?.belowThreshold).toBe(false)
  })

  it('0 views has no preview figure at all — the zero case is a placeholder, not ₹0.00 of nothing', () => {
    expect(clipRewardPreview({ validViews: 0, payoutPer1kViews: rate })).toBeNull()
    expect(clipRewardPreview({ validViews: null, payoutPer1kViews: rate })).toBeNull()
  })

  it('applies the cap to the raw gross: 12,000 × ₹50 → gross ₹600 → capped ₹300', () => {
    const preview = clipRewardPreview({
      validViews: 12000,
      payoutPer1kViews: rate,
      maxRewardPerSubmission: '300.0000',
    })
    expect(preview?.raw).toBe(600)
    expect(preview?.amount).toBe(300)
    expect(preview?.capped).toBe(true)
  })

  it('threshold cases: ₹49.95 and ₹72.50 fall under ₹100, ₹100.00 exactly pays', () => {
    const under1 = clipRewardPreview({
      validViews: 999,
      payoutPer1kViews: rate,
      minRewardThreshold: '100.0000',
    })
    expect(under1?.amount).toBe(49.95)
    expect(under1?.belowThreshold).toBe(true)

    const under2 = clipRewardPreview({
      validViews: 1450,
      payoutPer1kViews: rate,
      minRewardThreshold: '100.0000',
    })
    expect(under2?.amount).toBe(72.5)
    expect(under2?.belowThreshold).toBe(true)

    // Equal to the threshold is NOT below it — the server pays ₹100.00.
    const exact = clipRewardPreview({
      validViews: 2000,
      payoutPer1kViews: rate,
      minRewardThreshold: '100.0000',
    })
    expect(exact?.amount).toBe(100)
    expect(exact?.belowThreshold).toBe(false)
  })

  it('the threshold is compared against the capped amount, never the raw gross', () => {
    // Capped to ₹300, threshold ₹400: raw ₹600 would have cleared the bar, but
    // the rule is cap-then-threshold, so this credit is flagged as under it.
    const preview = clipRewardPreview({
      validViews: 12000,
      payoutPer1kViews: rate,
      maxRewardPerSubmission: '300.0000',
      minRewardThreshold: '400.0000',
    })
    expect(preview?.amount).toBe(300)
    expect(preview?.capped).toBe(true)
    expect(preview?.belowThreshold).toBe(true)
  })

  it('a zero raw amount is never flagged below-threshold', () => {
    const freeCampaign = clipRewardPreview({
      validViews: 500,
      payoutPer1kViews: '0.0000',
      minRewardThreshold: '100.0000',
    })
    expect(freeCampaign?.raw).toBe(0)
    expect(freeCampaign?.amount).toBe(0)
    expect(freeCampaign?.belowThreshold).toBe(false)
  })
})
