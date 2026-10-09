/**
 * The reward PREVIEW (docs/clippingfeature.md §10, docs/clippingphase.md §12).
 *
 * This is a display calculation and nothing more. It is never persisted, never
 * shown as earned, and never sent anywhere: the authoritative reward is computed
 * in PostgreSQL inside `admin_clip_approve` in Phase 7. Phase 4 exists to prove
 * the client can agree with that server to the paisa, because a creator who sees
 * one figure here and another on their statement would rightly stop trusting the
 * product.
 *
 * The rounding is the whole point. `round(x, 2)` in PostgreSQL is half-up-away-
 * from-zero on `numeric`, and IEEE-754 doubles cannot do that reliably: 1.999 *
 * 50 lands just above 99.95 in binary floating point. So the arithmetic runs on
 * BigInt in scaled integers and the division rounds explicitly.
 *
 * Derivation of the integer form, with rate held at its stored scale of
 * numeric(14,4):
 *
 *   reward_rupees = valid_views / 1000 * rate
 *   reward_paise  = reward_rupees * 100 = valid_views * rate / 10
 *   rate4         = rate * 10^4                        (exact integer scale)
 *   reward_paise  = valid_views * rate4 / 10^5
 *
 * `rewardPreview.test.ts` pins this against the whole §10.2 table, including the
 * 12,000 and 12,001 rows where a half-paise decides the answer.
 */

/** The stored scale of platform_settings/clip_campaigns.rate columns. */
const RATE_SCALE = 10_000n
/** divisor from the derivation above: 10 * 10^4 */
const PAISE_DIVISOR = 100_000n

export interface ClipRewardPreviewInput {
  /** Null until Phase 6 exists; that is why this is a preview and not a reward. */
  validViews: number | bigint | null | undefined
  payoutPer1kViews: number | string | null | undefined
  maxRewardPerSubmission?: number | string | null
  minRewardThreshold?: number | string | null
}

export interface ClipRewardPreviewResult {
  /** round(valid_views / 1000 * rate, 2) before the cap. */
  raw: number
  /** What the creator sees: the capped value when the cap applied. */
  amount: number
  /** The per-submission cap applied, so the UI can say why. */
  capped: boolean
  /** Under the campaign's minimum, which auto-defers at approval time (Phase 7). */
  belowThreshold: boolean
}

/** Parses a numeric from jsonb, which PostgREST may hand over as string. */
function toDecimal(value: number | string | null | undefined): number | null {
  if (value === null || value === undefined || value === '') return null
  const n = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(n) ? n : null
}

/**
 * Half-up rounding of a non-negative BigInt fraction. `(2n + den) / (2 * den)`
 * with integer division is the standard formulation: it rounds .5 and above up
 * without ever touching a float.
 */
function divideHalfUp(numerator: bigint, denominator: bigint): bigint {
  if (numerator < 0n) return -divideHalfUp(-numerator, denominator)
  return (2n * numerator + denominator) / (2n * denominator)
}

/**
 * round(valid_views / 1000.0 * payout_per_1k_views, 2), in rupees.
 *
 * Returns null when there is no view count to price - which is the normal state
 * in Phase 4, and the reason the UI shows a "pending review" placeholder instead
 * of a fabricated number.
 */
export function clipRewardPreview(input: ClipRewardPreviewInput): ClipRewardPreviewResult | null {
  const views = input.validViews === null || input.validViews === undefined ? null : Number(input.validViews)
  if (views === null || !Number.isFinite(views) || views <= 0) return null

  const rate = toDecimal(input.payoutPer1kViews)
  if (rate === null || rate < 0) return null

  const viewCount = BigInt(Math.floor(views))
  // numeric(14,4) is exact to four places; scale it so the whole product stays integral.
  const rateScaled = BigInt(Math.round(rate * Number(RATE_SCALE)))

  const paise = divideHalfUp(viewCount * rateScaled, PAISE_DIVISOR)
  const raw = Number(paise) / 100

  const cap = toDecimal(input.maxRewardPerSubmission)
  const capped = cap !== null && raw > cap
  const amount = capped ? (cap as number) : raw

  const threshold = toDecimal(input.minRewardThreshold)

  return {
    raw,
    amount,
    capped,
    // Server rule (Phase 7 §12): the threshold zeroes a POSITIVE amount that
    // falls short — `0 < amount < threshold`. A zero raw amount is not
    // "below threshold", it is simply zero, so the flag must stay false or the
    // preview would promise a zeroing the server never performs.
    belowThreshold: threshold !== null && amount > 0 && amount < threshold,
  }
}

/**
 * The label that keeps this honest. It is rendered next to every preview figure
 * and asserted in the component test, because a preview that is not labelled as
 * a preview is a claim about money that PayPage has not earned yet.
 */
export const CLIP_REWARD_PREVIEW_LABEL = 'preview — not yet credited'

/**
 * What the table shows when there is no view count to price. Deliberately not a
 * zero: ₹0.00 would read as "this video earned nothing" rather than "we have not
 * counted its views yet", which is the true state until Phase 6.
 */
export const CLIP_REWARD_PREVIEW_PENDING = 'pending review'
