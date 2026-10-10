import { formatInr } from '../../../lib/format'

/**
 * Phase 9 locked-money copy (docs/clippingphase.md §4/§9/§15).
 *
 * Pure functions, extracted so both the withdrawal form and the earnings
 * block share one wording source and Vitest can assert the exact strings
 * without rendering: money copy that drifts between two call sites is money
 * copy that eventually lies.
 *
 * Every figure passed in is server-sourced (the RPC's `locked_clips` /
 * `available`, or `creator_clipped_summary`'s totals) — these functions only
 * format, they never derive a balance.
 */

/**
 * The muted informational line above the amount input when locked money
 * exists. Returns null at zero locked (docs §9: no empty "you have nothing
 * locked" row).
 */
export function withdrawalLockedLine(lockedClips: number): string | null {
  if (!(lockedClips > 0)) return null
  return `${formatInr(lockedClips)} is locked in clipping campaigns and cannot be withdrawn yet.`
}

/**
 * The insufficient-balance message, three ways (docs §15 error table):
 *
 * - locked money present, some spendable → the specific sentence naming the
 *   locked amount and the two actions that release it (docs §4);
 * - locked money present, nothing spendable (locked exceeds ledger — clamped
 *   at 0.00) → the no-funds sentence;
 * - no locked money → the generic message the pre-Phase-9 form always showed.
 */
export function insufficientBalanceMessage(available: number, lockedClips: number): string {
  if (lockedClips > 0) {
    if (!(available > 0)) return 'No funds are currently available to withdraw.'
    return `${formatInr(lockedClips)} of your balance is locked in clipping campaigns. Stop the campaign or ask the admin to close it to make that money available.`
  }
  return `Insufficient balance. Available: ${formatInr(available)}.`
}

/**
 * The earnings Clips block's locked-card note (docs §9): copy honesty — the
 * lock is released only by the creator's own stop or an admin's close, never
 * automatically.
 */
export function earningsLockedHint(): string {
  return 'Unlocks when you stop the campaign or the admin closes it'
}

